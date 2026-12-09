import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Organization } from '@prisma/client';
import { object, type ZodRawShape } from 'zod';
import { MainMcp } from '@gitroom/backend/mcp/main.mcp';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';

@Controller('/public/v1/authoring')
export class AuthoringController {
  constructor(private readonly authoring: MainMcp) {}

  @Get('/integrations')
  async integrations(@GetOrgFromRequest() org: Organization) {
    return this.result(await this.authoring.listOfProviders(org.id));
  }

  @Get('/calendar')
  async calendar(
    @GetOrgFromRequest() org: Organization,
    @Query() query: Record<string, string>
  ) {
    const input = this.input<Parameters<MainMcp['listPosts']>[1]>(
      'POSTIZ_LIST_POSTS',
      {
        year: Number(query.year),
        month: Number(query.month),
        week: Number(query.week),
        day: Number(query.day),
        display: query.display,
      }
    );
    return this.result(await this.authoring.listPosts(org.id, input));
  }

  @Post('/posts')
  async create(@GetOrgFromRequest() org: Organization, @Body() body: unknown) {
    const input = this.input<Parameters<MainMcp['schedulePost']>[1]>(
      'POSTIZ_SCHEDULE_POST',
      body
    );
    if (input.type === 'update') {
      throw new BadRequestException('Use the post update route');
    }
    return this.result(await this.authoring.schedulePost(org.id, input));
  }

  @Get('/posts/:id')
  async read(
    @GetOrgFromRequest() org: Organization,
    @Param('id') postId: string
  ) {
    return this.result(await this.authoring.getPost(org.id, { postId }));
  }

  @Put('/posts/:id')
  async update(
    @GetOrgFromRequest() org: Organization,
    @Param('id') postId: string,
    @Body() body: Record<string, unknown>
  ) {
    const input = this.input<Parameters<MainMcp['schedulePost']>[1]>(
      'POSTIZ_SCHEDULE_POST',
      { ...body, type: 'update', postId }
    );
    return this.result(await this.authoring.schedulePost(org.id, input));
  }

  @Delete('/posts/:id')
  async remove(
    @GetOrgFromRequest() org: Organization,
    @Param('id') postId: string
  ) {
    return this.result(await this.authoring.deletePost(org.id, { postId }));
  }

  private input<T>(toolName: string, value: unknown): T {
    const tools = Reflect.getMetadata('MCP_TOOL', MainMcp.prototype) as {
      data: { toolName: string; zod?: ZodRawShape };
    }[];
    const definition = tools.find((tool) => tool.data.toolName === toolName);
    if (!definition?.data.zod) {
      throw new Error('Authoring input schema is unavailable');
    }
    const parsed = object(definition.data.zod).safeParse(value);
    if (!parsed.success) {
      throw new BadRequestException('Invalid authoring input');
    }
    return parsed.data as T;
  }

  private result(content: { type: string; text: string }[]): unknown {
    return JSON.parse(content[0].text) as unknown;
  }
}
