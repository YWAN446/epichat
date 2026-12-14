import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetProviders, googleSignInEnabled } from "@/lib/supabase/providers";

const answer = (external: Record<string, boolean>, ok = true) => vi.fn().mockResolvedValue({ ok, json: async () => ({ external, disable_signup: false }) });

describe("whether the sign-in page offers Google", () => {
  beforeEach(() => {
    forgetProviders();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable");
  });

  it("follows the Supabase project's own switch, read from its public settings", async () => {
    const on = answer({ email: true, google: true });
    expect(await googleSignInEnabled(on)).toBe(true);
    expect(on).toHaveBeenCalledWith("https://project.supabase.co/auth/v1/settings", expect.objectContaining({ headers: { apikey: "publishable" } }));
    forgetProviders();
    expect(await googleSignInEnabled(answer({ email: true, google: false }))).toBe(false);
    forgetProviders();
    expect(await googleSignInEnabled(answer({ email: true }))).toBe(false);
  });

  it("asks once a minute, not on every page view", async () => {
    let clock = 1_000_000;
    const now = () => clock;
    const off = answer({ google: false });
    await googleSignInEnabled(off, now);
    clock += 59_000;
    const on = answer({ google: true });
    expect(await googleSignInEnabled(on, now)).toBe(false);
    expect(on).not.toHaveBeenCalled();
    clock += 2_000;
    expect(await googleSignInEnabled(on, now)).toBe(true);
  });

  it("hides the button, and never fails the page, when the settings cannot be read; it asks again sooner", async () => {
    let clock = 1_000_000;
    const now = () => clock;
    expect(await googleSignInEnabled(vi.fn().mockRejectedValue(new Error("timeout")), now)).toBe(false);
    clock += 16_000;
    expect(await googleSignInEnabled(answer({ google: true }), now)).toBe(true);
    forgetProviders();
    expect(await googleSignInEnabled(answer({ google: true }, false))).toBe(false);
    forgetProviders();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const never = answer({ google: true });
    expect(await googleSignInEnabled(never)).toBe(false);
    expect(never).not.toHaveBeenCalled();
  });
});
