import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { InviteForm } from "@/components/invite-form";
import { MemberActions } from "@/components/member-actions";
import { RevokeInvite } from "@/components/revoke-invite";
import { getMe, serverApi } from "@/lib/server-auth";
import type { Member, PendingInvite } from "@/lib/api";
import { ASSIGNABLE, roleLabel } from "@/lib/roles";
export default async function TeamPage() {
  const me = await getMe();
  const m = me?.memberships[0];
  if (!me || !m || m.org.status !== "APPROVED") redirect("/dashboard");
  if (!["OWNER", "ADMIN", "MANAGER"].includes(m.role)) redirect("/dashboard");
  const canInvite = ASSIGNABLE[m.role].length > 0;
  const { members } = await serverApi<{
    members: Member[];
  }>("/team/members");
  const invites = canInvite
    ? (
        await serverApi<{
          invitations: PendingInvite[];
        }>("/team/invitations")
      ).invitations
    : [];
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl lg:text-4xl">Team</h1>
        <p className="mt-1 text-muted-foreground">Invite teammates and control what each role can do.</p>
      </div>

      {canInvite && (
        <Card className="p-6">
          <h2 className="mb-4 text-lg font-semibold">Invite a teammate</h2>
          <InviteForm myRole={m.role} />
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="px-5 py-3 font-medium">Member</th>
              <th className="px-5 py-3 font-medium">Role</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {members.map((mem) => (
              <tr key={mem.id} className="border-b border-border last:border-0">
                <td className="px-5 py-4">
                  <div className="font-semibold">{mem.user.name}</div>
                  <div className="text-xs text-muted-foreground">{mem.user.email}</div>
                </td>
                <td className="px-5 py-4">
                  <Badge variant="secondary">{roleLabel(mem.role)}</Badge>
                </td>
                <td className="px-5 py-4">
                  <Badge
                    className={
                      mem.isActive
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "bg-slate-500/15 text-slate-600 dark:text-slate-300"
                    }
                  >
                    {mem.isActive ? "Active" : "Deactivated"}
                  </Badge>
                </td>
                <td className="px-5 py-4">
                  <MemberActions member={mem} myRole={m.role} isSelf={mem.user.id === me.id} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {canInvite && invites.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Pending invitations</h2>
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[600px] text-left text-sm">
              <tbody>
                {invites.map((i) => (
                  <tr key={i.id} className="border-b border-border last:border-0">
                    <td className="px-5 py-4">{i.email}</td>
                    <td className="px-5 py-4">
                      <Badge variant="secondary">{roleLabel(i.role)}</Badge>
                    </td>
                    <td className="px-5 py-4 text-muted-foreground">
                      Expires {new Date(i.expiresAt).toLocaleDateString("en-IN")}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <RevokeInvite id={i.id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}
