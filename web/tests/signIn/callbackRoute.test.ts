import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { GET } from "@/app/auth/callback/route";
import { createClient } from "@/lib/supabase/server";

const exchange = vi.fn();
const at = (query: string) => GET(new Request(`https://epichat-ai.vercel.app/auth/callback${query}`));

describe("the route Google sign-in comes back to", () => {
  beforeEach(() => {
    exchange.mockReset();
    vi.mocked(createClient).mockResolvedValue({ auth: { exchangeCodeForSession: exchange } } as never);
  });

  it("trades the code for a session and goes to the chat, where the usual checks apply", async () => {
    exchange.mockResolvedValue({ error: null });
    const response = await at("?code=abc123");
    expect(exchange).toHaveBeenCalledWith("abc123");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://epichat-ai.vercel.app/chat");
  });

  it("goes back to the sign-in page, saying so, when the code does not work or there is none", async () => {
    exchange.mockResolvedValue({ error: { message: "invalid request" } });
    expect((await at("?code=spent")).headers.get("location")).toBe("https://epichat-ai.vercel.app/sign-in?google=failed");
    exchange.mockClear();
    // Not "?error=": Supabase's browser client reads that name on any page as the answer to a sign-in of its own.
    expect((await at("?error=access_denied&error_description=The+user+denied+access")).headers.get("location")).toBe("https://epichat-ai.vercel.app/sign-in?google=failed");
    expect(exchange).not.toHaveBeenCalled();
  });

  it("goes nowhere but its own pages, whatever the address asks for", async () => {
    exchange.mockResolvedValue({ error: null });
    const response = await at("?code=abc123&next=https://evil.example/&redirect_to=//evil.example");
    expect(response.headers.get("location")).toBe("https://epichat-ai.vercel.app/chat");
  });
});
