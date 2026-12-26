// How each kind of notification reads and where it leads.
const KINDS = {
  mention: { icon: "comment", title: (n, t) => `${n.actor} ${t("notify.mentioned")} · ${n.display_id}` },
  test_failed: { icon: "alert", title: (n, t) => `${n.display_id} ${t("notify.testFailed")}` },
  project_added: { icon: "userPlus", title: (n, t) => t("notify.projectAdded").replace("{name}", n.project_name) },
};
export const kindOf = (n) => KINDS[n.type] ?? KINDS.mention;
export const linkOf = (n) => (n.object_id ? `/projects/${n.project_id}/objects/${n.object_id}` : `/projects/${n.project_id}/modules`);
