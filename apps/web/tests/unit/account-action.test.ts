import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { updateAccount } from "@/actions/account";
import { requireUser } from "@/lib/dal/auth";
import { updateAccountProfile } from "@/lib/services/account.service";
import { initialActionState } from "@/types/action";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/dal/auth", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/services/account.service", () => ({ updateAccountProfile: vi.fn() }));

describe("account settings submission", () => {
  let form: FormData;

  beforeEach(() => {
    form = new FormData();
    form.set("name", "  Aryan  ");
    vi.mocked(requireUser).mockResolvedValue({ id: "current-user" });
  });

  it("forwards only the validated name and refreshes the dashboard", async () => {
    form.set("email", "other@example.com");
    form.set("id", "another-user");
    const result = await updateAccount(initialActionState, form);

    expect(result.status).toBe("success");
    expect(updateAccountProfile).toHaveBeenCalledWith({ name: "Aryan" });
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });

  it("returns a field error without writing or refreshing on invalid input", async () => {
    form.set("name", "   ");
    const result = await updateAccount(initialActionState, form);

    expect(result.status).toBe("error");
    expect(result.fieldErrors?.name?.[0]).toBeTruthy();
    expect(updateAccountProfile).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("stops before writing when the session check redirects", async () => {
    const redirect = new Error("redirect to login");
    vi.mocked(requireUser).mockRejectedValueOnce(redirect);
    await expect(updateAccount(initialActionState, form)).rejects.toBe(redirect);
    expect(updateAccountProfile).not.toHaveBeenCalled();
  });
});
