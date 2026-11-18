import { createHash, randomBytes } from 'crypto';

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export const generateOpaqueToken = () => randomBytes(48).toString('base64url');
