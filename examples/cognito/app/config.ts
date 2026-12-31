const userPoolId = process.env.NEXT_PUBLIC_USER_POOL_ID?.trim();
const userPoolClientId = process.env.NEXT_PUBLIC_USER_POOL_CLIENT_ID?.trim();

export const cognito = userPoolId && userPoolClientId
  ? { userPoolId, userPoolClientId }
  : null;
