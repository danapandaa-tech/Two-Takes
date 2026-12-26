// WorkOS AuthKit. Convex insists that any variable read here has a value, so demo mode
// sets WORKOS_CLIENT_ID to "demo", which means "no WorkOS yet, use guest sessions".
//
// Use the client ID of the WorkOS environment's default application here, even when the site signs
// people in through another one: WorkOS puts the default ID in the issuer of every token.
const value = process.env.WORKOS_CLIENT_ID;
const clientId = value && value !== "demo" ? value : undefined;

export default {
  providers: clientId
    ? [
        {
          type: "customJwt" as const,
          issuer: "https://api.workos.com/",
          algorithm: "RS256" as const,
          jwks: `https://api.workos.com/sso/jwks/${clientId}`,
          applicationID: clientId,
        },
        {
          type: "customJwt" as const,
          issuer: `https://api.workos.com/user_management/${clientId}`,
          algorithm: "RS256" as const,
          jwks: `https://api.workos.com/sso/jwks/${clientId}`,
        },
      ]
    : [],
};
