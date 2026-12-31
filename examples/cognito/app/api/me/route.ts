import { CognitoJwtVerifier } from "aws-jwt-verify";
import { cognito } from "../../config";
import { sessionResponse } from "./session";

export const runtime = "nodejs";

const verifier = cognito && CognitoJwtVerifier.create({
  userPoolId: cognito.userPoolId,
  clientId: cognito.userPoolClientId,
  tokenUse: "access",
});

export function GET(request: Request) {
  return sessionResponse(request, verifier && ((token) => verifier.verify(token)));
}
