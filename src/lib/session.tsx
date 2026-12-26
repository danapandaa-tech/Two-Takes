import { ConvexProviderWithAuthKit } from "@convex-dev/workos";
import * as Sentry from "@sentry/react";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-react";
import { ConvexProvider, ConvexReactClient, useConvexAuth } from "convex/react";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { guestKey } from "./browser";

interface Session {
  loading: boolean;
  signedIn: boolean;
  /** True when WorkOS isn't set up and this browser is using a guest session. */
  demo: boolean;
  name: string;
  signIn: () => void;
  signOut: () => void;
  /** Spread into every Convex call that needs to know who is asking. */
  who: { guestKey?: string };
}
const Context = createContext<Session | null>(null);
export function useSession(): Session {
  const s = useContext(Context);
  if (!s) throw new Error("useSession needs a SessionProvider");
  return s;
}

const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined;
const clientId = import.meta.env.VITE_WORKOS_CLIENT_ID as string | undefined;
export const convex = convexUrl ? new ConvexReactClient(convexUrl) : null;

const GUEST: Session = {
  loading: false, signedIn: true, demo: true, name: "Guest", signIn: () => {}, signOut: () => {}, who: { guestKey },
};

function WorkOSSession({ children }: { children: ReactNode }) {
  const { user, signIn, signOut } = useAuth();
  const { isLoading, isAuthenticated } = useConvexAuth();
  // Errors are grouped by account id only. No name or email leaves the browser for Sentry.
  useEffect(() => Sentry.setUser(user ? { id: user.id } : null), [user]);
  const value = useMemo<Session>(
    () => ({
      loading: isLoading,
      signedIn: isAuthenticated,
      demo: false,
      name: user?.firstName ?? "You",
      signIn: () => void signIn({ state: { returnTo: location.pathname + location.search } }),
      signOut: () => signOut({ returnTo: location.origin }),
      who: {},
    }),
    [isLoading, isAuthenticated, user, signIn, signOut],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  if (!convex) return null;
  if (!clientId) {
    return (
      <ConvexProvider client={convex}>
        <Context.Provider value={GUEST}>{children}</Context.Provider>
      </ConvexProvider>
    );
  }
  return (
    <AuthKitProvider
      clientId={clientId}
      // Without our own auth domain, WorkOS's session cookie is third-party and some browsers block it.
      // This keeps the session in local storage, so people stay signed in after a reload.
      devMode
      // On this computer, go through Vite's proxy (vite.config.ts), so WorkOS needs no CORS entry for localhost.
      {...(import.meta.env.DEV ? { apiHostname: location.hostname, port: Number(location.port), https: false } : {})}
      redirectUri={(import.meta.env.VITE_WORKOS_REDIRECT_URI as string | undefined) || `${location.origin}/callback`}
      onRedirectCallback={({ state }) => {
        const to = typeof state?.returnTo === "string" && /^\/(?!\/)/.test(state.returnTo) ? state.returnTo : "/studio";
        location.replace(to);
      }}
    >
      <ConvexProviderWithAuthKit client={convex} useAuth={useAuth}>
        <WorkOSSession>{children}</WorkOSSession>
      </ConvexProviderWithAuthKit>
    </AuthKitProvider>
  );
}
