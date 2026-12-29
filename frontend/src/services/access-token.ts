type AccessTokenListener = (token: string | null) => void;

let accessToken: string | null = null;
let listener: AccessTokenListener | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
  listener?.(token);
}

export function onAccessTokenChange(next: AccessTokenListener): void {
  listener = next;
}
