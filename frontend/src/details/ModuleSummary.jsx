import { useI18n } from "../i18n.jsx";

// The facts of an opened module: what it holds and how well it is covered.
export default function ModuleSummary({ module, objects, requirementsOf, relations }) {
  const { t } = useI18n();
  const reqs = [...new Map(objects.flatMap(requirementsOf).map((r) => [r.id, r])).values()];
  const tested = reqs.filter((r) => relations[r.id]?.tests > 0).length;
  const suspects = [...objects, ...reqs].filter((o) => [...(relations[o.id]?.parents ?? []), ...(relations[o.id]?.children ?? [])].some((n) => n.suspect)).length;
  const people = (module.assignees ?? []).map((u) => u.full_name || u.username).join(", ");
  const facts = [
    [t("modules.objects"), objects.length],
    [t("nav.requirements"), reqs.length],
    [t("details.tested"), reqs.length ? `${Math.round((100 * tested) / reqs.length)} %` : "—"],
    [t("details.suspect"), suspects],
    [t("details.responsible"), people || "—"],
  ];
  return <dl className="module-facts">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}
