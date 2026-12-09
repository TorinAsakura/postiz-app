import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MainMcp } from '@gitroom/backend/mcp/main.mcp';
import { PublicAuthMiddleware } from '@gitroom/backend/services/auth/public.auth.middleware';
import { OrganizationService } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.service';
import { OAuthService } from '@gitroom/nestjs-libraries/database/prisma/oauth/oauth.service';
import { mock } from 'jest-mock-extended';
import { AuthoringController } from './authoring.controller';

describe('Authoring HTTP boundary', () => {
  let app: INestApplication;
  let url: string;
  const authoring = mock<MainMcp>();
  const organizations = mock<OrganizationService>();
  const oauth = mock<OAuthService>();
  const draft = {
    type: 'draft',
    configId: 'config',
    generatePictures: false,
    providerId: 'channel-a',
    posts: [{ text: 'Private draft', images: [] }],
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthoringController],
      providers: [{ provide: MainMcp, useValue: authoring }],
    }).compile();
    app = module.createNestApplication();
    const auth = new PublicAuthMiddleware(organizations, oauth);
    app.use(auth.use.bind(auth));
    await app.listen(0, '127.0.0.1');
    url = (await app.getUrl()) + '/public/v1/authoring';
  });

  afterAll(() => app.close());
  beforeEach(() => {
    jest.clearAllMocks();
    organizations.getOrgByApiKey.mockResolvedValue(
      mock<Awaited<ReturnType<OrganizationService['getOrgByApiKey']>>>({
        id: 'org-a',
      })
    );
  });

  function request(
    path: string,
    method = 'GET',
    body?: unknown,
    key = 'api-key'
  ) {
    return fetch(url + path, {
      method,
      headers: { authorization: key, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  it('rejects missing and invalid credentials before authoring', async () => {
    expect((await request('/posts/root', 'GET', undefined, '')).status).toBe(
      401
    );
    organizations.getOrgByApiKey.mockResolvedValueOnce(null);
    expect(
      (await request('/posts/root', 'GET', undefined, 'wrong')).status
    ).toBe(401);
    expect(authoring.getPost).not.toHaveBeenCalled();
  });

  it('returns the authoring view for the authenticated organization', async () => {
    authoring.getPost.mockResolvedValue([
      { type: 'text', text: JSON.stringify({ id: 'root', state: 'DRAFT' }) },
    ]);
    const response = await request('/posts/root');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: 'root', state: 'DRAFT' });
    expect(authoring.getPost).toHaveBeenCalledWith('org-a', { postId: 'root' });
  });

  it('keeps draft content and images in one native authoring call', async () => {
    authoring.schedulePost.mockResolvedValue([
      {
        type: 'text',
        text: JSON.stringify({
          action: 'created',
          posts: [{ postId: 'root' }],
        }),
      },
    ]);
    const response = await request('/posts', 'POST', draft);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      action: 'created',
      posts: [{ postId: 'root' }],
    });
    expect(authoring.schedulePost).toHaveBeenCalledTimes(1);
    expect(authoring.schedulePost).toHaveBeenCalledWith('org-a', draft);
  });

  it('validates input against the existing tool schema before writing', async () => {
    const response = await request('/posts', 'POST', { ...draft, posts: [] });
    expect(response.status).toBe(400);
    expect(authoring.schedulePost).not.toHaveBeenCalled();
  });

  it('does not turn a create request into an update', async () => {
    const response = await request('/posts', 'POST', {
      ...draft,
      type: 'update',
      postId: 'root',
    });
    expect(response.status).toBe(400);
    expect(authoring.schedulePost).not.toHaveBeenCalled();
  });

  it('uses the update resource identity instead of a body-supplied identity', async () => {
    authoring.schedulePost.mockResolvedValue([
      {
        type: 'text',
        text: JSON.stringify({
          action: 'updated',
          posts: [{ postId: 'root' }],
        }),
      },
    ]);
    const response = await request('/posts/root', 'PUT', {
      ...draft,
      postId: 'other',
    });
    expect(response.status).toBe(200);
    expect(authoring.schedulePost).toHaveBeenCalledWith('org-a', {
      ...draft,
      type: 'update',
      postId: 'root',
    });
  });

  it('preserves the calendar arguments and rejects an invalid range', async () => {
    authoring.listPosts.mockResolvedValue([{ type: 'text', text: '[]' }]);
    const calendar = '?year=2026&month=12&week=50&day=4&display=month';
    expect((await request('/calendar' + calendar)).status).toBe(200);
    expect(authoring.listPosts).toHaveBeenCalledWith('org-a', {
      year: 2026,
      month: 12,
      week: 50,
      day: 4,
      display: 'month',
    });
    expect(
      (await request('/calendar' + calendar.replace('month=12', 'month=13')))
        .status
    ).toBe(400);
    expect(authoring.listPosts).toHaveBeenCalledTimes(1);
  });

  it('retains the native deletion guard and organization', async () => {
    authoring.deletePost.mockResolvedValue([
      { type: 'text', text: '{"id":"root","deleted":true}' },
    ]);
    const response = await request('/posts/root', 'DELETE');
    expect(await response.json()).toEqual({ id: 'root', deleted: true });
    expect(authoring.deletePost).toHaveBeenCalledWith('org-a', {
      postId: 'root',
    });
  });
});
