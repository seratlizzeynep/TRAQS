// Pie chart of a few named parts. The numbers are also in the legend next to it, so the picture
// never carries information by colour alone.
const point = (share) => {
  const a = share * 2 * Math.PI - Math.PI / 2;
  return `${50 + 48 * Math.cos(a)} ${50 + 48 * Math.sin(a)}`;
};

export default function Pie({ label, parts }) {
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  const visible = parts.filter((p) => p.value > 0);
  let done = 0;
  return (
    <svg className="pie" viewBox="0 0 100 100" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
      {total === 0 && <circle cx="50" cy="50" r="48" className="pie-empty" />}
      {visible.map((p) => {
        const from = done / total;
        done += p.value;
        const title = <title>{`${p.label}: ${p.value} (${Math.round((p.value / total) * 100)} %)`}</title>;
        if (visible.length === 1) return <circle key={p.key} cx="50" cy="50" r="48" className={`pie-${p.key}`}>{title}</circle>;
        return (
          <path key={p.key} className={`pie-${p.key}`} d={`M50 50 L${point(from)} A48 48 0 ${p.value / total > 0.5 ? 1 : 0} 1 ${point(done / total)} Z`}>{title}</path>
        );
      })}
    </svg>
  );
}
