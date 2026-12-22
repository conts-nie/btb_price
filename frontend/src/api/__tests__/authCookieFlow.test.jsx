import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api, { ensureCsrfToken, extractApiError, getCookie, setCsrfToken } from "../client";
import { AuthProvider } from "@/context/AuthContext";
import { useAuth } from "@/hooks/useAuth";

function AuthStatusHarness() {
  const { user, loading, isAuthenticated, login, logout } = useAuth();
  if (loading) return <div>loading</div>;
  return (
    <div>
      <div data-testid="auth-state">{isAuthenticated ? user.username : "guest"}</div>
      <button
        type="button"
        onClick={() => login({ username: "sokha", password: "Str0ng-pass-123" })}
      >
        login
      </button>
      <button type="button" onClick={() => logout()}>
        logout
      </button>
    </div>
  );
}

describe("Cookie + CSRF authentication client and AuthContext", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    window.localStorage.clear();
    setCsrfToken("");
  });

  it("uses credentialed requests and reads csrftoken from document.cookie", () => {
    expect(api.defaults.withCredentials).toBe(true);
    document.cookie = "csrftoken=test-csrf-123; path=/";
    expect(getCookie("csrftoken")).toBe("test-csrf-123");
  });

  it("fetches /auth/csrf/ when csrftoken cookie is absent and attaches X-CSRFToken on unsafe requests", async () => {
    const adapter = vi.fn(async (config) => {
      if (config.url === "/auth/csrf/") {
        return {
          data: { csrfToken: "fetched-csrf-token" },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      return {
        data: { ok: true },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    });

    const prevAdapter = api.defaults.adapter;
    api.defaults.adapter = adapter;
    try {
      await api.post("/prices/submit/", { price: 5000 });
      expect(adapter).toHaveBeenCalledTimes(2);
      expect(adapter.mock.calls[0][0].url).toBe("/auth/csrf/");
      expect(adapter.mock.calls[1][0].headers["X-CSRFToken"]).toBe("fetched-csrf-token");
      expect(adapter.mock.calls[1][0].headers.Authorization).toBeUndefined();
      expect(window.localStorage.getItem("btb_auth_token")).toBeNull();
    } finally {
      api.defaults.adapter = prevAdapter;
    }
  });

  it("authenticates and logs out through AuthContext using cookies + CSRF without localStorage tokens", async () => {
    let loggedIn = false;
    const adapter = vi.fn(async (config) => {
      if (config.url === "/auth/csrf/") {
        return {
          data: { csrfToken: "boot-csrf" },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/auth/me/") {
        if (!loggedIn) {
          const err = new Error("Unauthorized");
          err.response = { status: 401, data: { detail: "Authentication required." } };
          err.config = config;
          throw err;
        }
        return {
          data: { id: 1, username: "sokha", role: "contributor", phone_verified: true },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/auth/login/") {
        expect(config.headers["X-CSRFToken"]).toBe("boot-csrf");
        loggedIn = true;
        return {
          data: {
            user: { id: 1, username: "sokha", role: "contributor", phone_verified: true },
            csrfToken: "rotated-csrf",
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/auth/logout/") {
        expect(config.headers["X-CSRFToken"]).toBe("rotated-csrf");
        loggedIn = false;
        return { data: "", status: 204, statusText: "No Content", headers: {}, config };
      }
      throw new Error(`Unexpected request: ${config.url}`);
    });

    const prevAdapter = api.defaults.adapter;
    api.defaults.adapter = adapter;
    const user = userEvent.setup();

    try {
      render(
        <AuthProvider>
          <AuthStatusHarness />
        </AuthProvider>
      );

      expect(await screen.findByTestId("auth-state")).toHaveTextContent("guest");
      expect(window.localStorage.getItem("btb_auth_token")).toBeNull();

      await user.click(screen.getByRole("button", { name: "login" }));
      await waitFor(() =>
        expect(screen.getByTestId("auth-state")).toHaveTextContent("sokha")
      );
      expect(window.localStorage.getItem("btb_auth_token")).toBeNull();

      await user.click(screen.getByRole("button", { name: "logout" }));
      await waitFor(() =>
        expect(screen.getByTestId("auth-state")).toHaveTextContent("guest")
      );
    } finally {
      api.defaults.adapter = prevAdapter;
    }
  });

  it("extracts detail and field errors cleanly", () => {
    expect(
      extractApiError({ response: { data: { phone: ["Invalid phone."] } } })
    ).toEqual({
      message: "Invalid phone.",
      fields: { phone: "Invalid phone." },
    });
    expect(ensureCsrfToken).toBeTypeOf("function");
  });
});
