import { describe, expect, it } from "vitest"
import {
  adminPlanKind,
  adminProCapabilities,
  countSignupsBetween,
  countsAsPaying,
  decideAdminProChange,
  filterAdminUsers,
  formatConversion,
  isGrantedOrPromoPlan,
  isUserUuid,
  madridDayRange,
  paginateAdminUsers,
  sortAdminUsersBySignup,
  summarizeAdminUsers,
  type AdminUserRow,
} from "./admin-users"

const user = (row: Partial<AdminUserRow> & Pick<AdminUserRow, "email" | "created_at" | "plan">): AdminUserRow => ({
  id: row.id ?? "00000000-0000-0000-0000-000000000001",
  canGrant: row.canGrant ?? row.plan === "free",
  canRevoke: row.canRevoke ?? false,
  ...row,
})

describe("adminPlanKind", () => {
  it("trata la ausencia de plan como gratis", () => {
    expect(adminPlanKind(null)).toBe("free")
    expect(adminPlanKind({})).toBe("free")
  })

  it("distingue beta, 50 primeros, vitalicio y mensual", () => {
    expect(adminPlanKind({ plan: "pro", source: "early_access" })).toBe("early_access")
    expect(adminPlanKind({ plan: "pro", source: "first_fifty" })).toBe("first_fifty")
    expect(adminPlanKind({ plan: "founder", source: "stripe" })).toBe("lifetime")
    expect(adminPlanKind({ plan: "pro", source: "manual" })).toBe("lifetime")
    expect(adminPlanKind({ plan: "pro", source: "admin_grant" })).toBe("lifetime")
    expect(adminPlanKind({ plan: "pro", source: "stripe", subscription_status: "active" })).toBe("monthly")
    expect(adminPlanKind({ plan: "pro", source: "stripe", subscription_status: "trialing" })).toBe("monthly")
    expect(adminPlanKind({ plan: "pro", source: "stripe", subscription_status: "past_due" })).toBe("monthly")
  })

  it("un mensual cancelado cuenta como gratis", () => {
    expect(adminPlanKind({ plan: "pro", source: "stripe", subscription_status: "canceled" })).toBe("free")
    expect(adminPlanKind({ plan: "free", source: "stripe", subscription_status: "canceled" })).toBe("free")
  })

  it("no deja que una fuente vitalicia se confunda con un mensual", () => {
    expect(adminPlanKind({ plan: "pro", source: "first_fifty", subscription_status: "active" })).toBe("first_fifty")
    expect(adminPlanKind({ plan: "pro", source: "admin_grant", subscription_status: "canceled" })).toBe("lifetime")
  })
})

describe("decideAdminProChange", () => {
  it("concede Pro de por vida a quien está en gratis, también si canceló un mensual", () => {
    expect(decideAdminProChange(null, "grant")).toEqual({ ok: true, plan: "pro", source: "admin_grant" })
    expect(decideAdminProChange({ plan: "free" }, "grant")).toEqual({ ok: true, plan: "pro", source: "admin_grant" })
    expect(decideAdminProChange({ plan: "pro", source: "stripe", subscription_status: "canceled" }, "grant")).toEqual({
      ok: true,
      plan: "pro",
      source: "admin_grant",
    })
  })

  it("no toca un Pro de pago, de los 50 primeros, de la beta ni uno ya vitalicio", () => {
    expect(decideAdminProChange({ plan: "pro", source: "stripe", subscription_status: "active" }, "grant").ok).toBe(false)
    expect(decideAdminProChange({ plan: "founder", source: "stripe" }, "grant").ok).toBe(false)
    expect(decideAdminProChange({ plan: "pro", source: "first_fifty" }, "grant").ok).toBe(false)
    expect(decideAdminProChange({ plan: "pro", source: "early_access" }, "grant").ok).toBe(false)
    expect(decideAdminProChange({ plan: "pro", source: "manual" }, "grant").ok).toBe(false)
    expect(decideAdminProChange({ plan: "pro", source: "admin_grant" }, "grant").ok).toBe(false)
    const paid = decideAdminProChange({ plan: "pro", source: "stripe", subscription_status: "active" }, "grant")
    if (!paid.ok) expect(paid.error).toMatch(/pago/)
    const first = decideAdminProChange({ plan: "pro", source: "first_fifty" }, "grant")
    if (!first.ok) expect(first.error).toMatch(/50 primeros/)
  })

  it("quitar solo revoca el Pro otorgado desde Administración", () => {
    expect(decideAdminProChange({ plan: "pro", source: "admin_grant" }, "revoke")).toEqual({
      ok: true,
      plan: "free",
      source: "stripe",
    })
    expect(decideAdminProChange({ plan: "pro", source: "first_fifty" }, "revoke").ok).toBe(false)
    expect(decideAdminProChange({ plan: "pro", source: "early_access" }, "revoke").ok).toBe(false)
    expect(decideAdminProChange({ plan: "founder", source: "stripe" }, "revoke").ok).toBe(false)
    expect(decideAdminProChange({ plan: "pro", source: "stripe", subscription_status: "active" }, "revoke").ok).toBe(false)
    expect(decideAdminProChange({ plan: "pro", source: "manual" }, "revoke").ok).toBe(false)
    expect(decideAdminProChange({ plan: "free" }, "revoke").ok).toBe(false)
    const blocked = decideAdminProChange({ plan: "pro", source: "first_fifty" }, "revoke")
    if (!blocked.ok) expect(blocked.error).toMatch(/Administración/)
  })

  it("los botones coinciden con lo que el servidor permite", () => {
    expect(adminProCapabilities(null)).toEqual({ canGrant: true, canRevoke: false })
    expect(adminProCapabilities({ plan: "pro", source: "admin_grant" })).toEqual({ canGrant: false, canRevoke: true })
    expect(adminProCapabilities({ plan: "pro", source: "first_fifty" })).toEqual({ canGrant: false, canRevoke: false })
    expect(adminProCapabilities({ plan: "pro", source: "stripe", subscription_status: "active" })).toEqual({
      canGrant: false,
      canRevoke: false,
    })
  })

  it("acepta un id de usuario en formato uuid y rechaza el resto", () => {
    expect(isUserUuid("2f1a0c8e-4b3d-4a11-9c2f-7e6d5b4a3210")).toBe(true)
    expect(isUserUuid("no-es-un-uuid")).toBe(false)
    expect(isUserUuid("")).toBe(false)
  })
})

describe("summarizeAdminUsers", () => {
  it("cuenta usuarios, Pro, pagos y las cifras del panel de Administración", () => {
    const now = new Date("2026-11-21T15:00:00.000Z")
    const totals = summarizeAdminUsers([
      { plan: "free", created_at: "2026-11-20T10:00:00.000Z" },
      { plan: "early_access", source: "early_access", created_at: "2026-10-01T00:00:00.000Z" },
      { plan: "first_fifty", source: "first_fifty", created_at: "2026-10-02T00:00:00.000Z" },
      { plan: "lifetime", source: "manual", created_at: "2026-10-03T00:00:00.000Z" },
      { plan: "lifetime", source: "admin_grant", created_at: "2026-11-18T00:00:00.000Z" },
      { plan: "lifetime", source: "stripe", created_at: "2026-11-01T00:00:00.000Z" },
      { plan: "monthly", source: "stripe", created_at: "2026-11-21T00:00:00.000Z" },
    ], now)
    expect(totals).toEqual({
      users: 7,
      pro: 6,
      paying: 2,
      monthlyPaid: 1,
      lifetimePaid: 1,
      firstFifty: 1,
      adminGrant: 1,
      free: 1,
      signedUpLast7Days: 3,
      signedUpLast30Days: 4,
      organicPaying: 2,
      organicUsers: 3,
    })
  })
})

describe("conversión y altas de un periodo", () => {
  it("deja fuera de la conversión limpia a la beta, los 50 primeros y los regalados", () => {
    expect(isGrantedOrPromoPlan("early_access", "early_access")).toBe(true)
    expect(isGrantedOrPromoPlan("first_fifty", "first_fifty")).toBe(true)
    expect(isGrantedOrPromoPlan("lifetime", "admin_grant")).toBe(true)
    expect(isGrantedOrPromoPlan("lifetime", "manual")).toBe(true)
    expect(isGrantedOrPromoPlan("free")).toBe(false)
    expect(isGrantedOrPromoPlan("monthly", "stripe")).toBe(false)
    expect(isGrantedOrPromoPlan("lifetime", "stripe")).toBe(false)
  })

  it("formatea la conversión en español, como 2 de 69 (2,9 %)", () => {
    expect(formatConversion(2, 69)).toBe("2 de 69 (2,9 %)")
    expect(formatConversion(2, 18)).toBe("2 de 18 (11,1 %)")
    expect(formatConversion(1, 4)).toBe("1 de 4 (25 %)")
    expect(formatConversion(0, 10)).toBe("0 de 10 (0 %)")
    expect(formatConversion(0, 0)).toBe("0 de 0 (0 %)")
  })

  it("cuenta altas de 30 días y de un periodo en hora de Madrid", () => {
    const now = new Date("2026-11-28T16:00:00.000Z")
    const users = [
      { created_at: "2026-11-28T10:00:00.000Z" },
      { created_at: "2026-11-21T16:00:00.000Z" },
      { created_at: "2026-10-29T16:00:00.000Z" },
      { created_at: "2026-10-28T15:59:00.000Z" },
    ]
    expect(summarizeAdminUsers(users.map((u) => ({ ...u, plan: "free" as const })), now).signedUpLast30Days).toBe(3)

    const winter = madridDayRange("2026-11-28", "2026-11-28")
    expect(winter).toEqual({
      start: Date.parse("2026-11-27T23:00:00.000Z"),
      end: Date.parse("2026-11-28T22:59:59.999Z"),
    })
    expect(countSignupsBetween(users, winter!.start, winter!.end)).toBe(1)

    const summer = madridDayRange("2026-07-01", "2026-07-01")
    expect(summer).toEqual({
      start: Date.parse("2026-06-30T22:00:00.000Z"),
      end: Date.parse("2026-07-01T21:59:59.999Z"),
    })

    expect(madridDayRange("28-11-2026", "2026-11-28")).toBeNull()
    expect(madridDayRange("2026-11-28", "2026-11-27")).toBeNull()
  })
})

describe("filterAdminUsers y paginación", () => {
  const users: AdminUserRow[] = [
    user({ email: "ana@example.com", created_at: "2026-01-02T00:00:00.000Z", plan: "monthly" }),
    user({ email: "luis@example.com", created_at: "2026-02-01T00:00:00.000Z", plan: "free" }),
    user({ email: "beta@example.com", created_at: "2026-03-01T00:00:00.000Z", plan: "early_access" }),
  ]

  it("busca por email y por nombre de plan", () => {
    expect(filterAdminUsers(users, "ANA").map((u) => u.email)).toEqual(["ana@example.com"])
    expect(filterAdminUsers(users, "gratis").map((u) => u.email)).toEqual(["luis@example.com"])
    expect(filterAdminUsers(users, "  ").length).toBe(3)
  })

  it("ordena del más reciente al más antiguo", () => {
    expect(sortAdminUsersBySignup(users).map((u) => u.email)).toEqual([
      "beta@example.com",
      "luis@example.com",
      "ana@example.com",
    ])
  })

  it("pagina y corrige páginas fuera de rango", () => {
    const many = Array.from({ length: 30 }, (_, i) => user({
      id: `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`,
      email: `u${i}@example.com`,
      created_at: "2026-01-01T00:00:00.000Z",
      plan: "free",
    }))
    expect(paginateAdminUsers(many, 1).items).toHaveLength(25)
    expect(paginateAdminUsers(many, 2)).toMatchObject({ page: 2, pages: 2, total: 30 })
    expect(paginateAdminUsers(many, 2).items).toHaveLength(5)
    expect(paginateAdminUsers(many, 99).page).toBe(2)
    expect(paginateAdminUsers(many, 0).page).toBe(1)
  })
})
