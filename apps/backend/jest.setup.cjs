const { createRequire } = process.getBuiltinModule('node:module');
const requireFromNode = createRequire(__filename);

jest.mock('file-type', () => requireFromNode('file-type'));
jest.mock('isomorphic-dompurify', () => requireFromNode('isomorphic-dompurify'));
jest.mock('nostr-tools', () => requireFromNode('nostr-tools'));
jest.mock('parse5', () => requireFromNode('parse5'));
