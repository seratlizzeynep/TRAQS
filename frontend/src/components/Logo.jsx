import { useId } from "react";

const T1 = [32, 24], T2 = [68, 24];
const G = [[7, 40], [29, 40], [50, 40], [71, 40], [93, 40]];
const B = [50, 93];
const FACETS = [
  [[G[0], T1, G[1]], "#3a1520"], [[T1, G[1], G[2]], "#4a1c2b"], [[T1, T2, G[2]], "#4a1c2b"],
  [[T2, G[2], G[3]], "#4a1c2b"], [[T2, G[3], G[4]], "#3a1520"],
  [[G[0], G[1], B], "#3a1520"], [[G[1], G[2], B], "#4a1c2b"], [[G[2], G[3], B], "#4a1c2b"], [[G[3], G[4], B], "#3a1520"],
];
const pts = (a) => a.map((p) => p.join(",")).join(" ");

// Brilliant-cut gem with a gold T: requirements (nodes) linked by traces.
export default function Logo({ size = 34, className }) {
  const id = useId().replace(/:/g, "");
  const T = "M32 49H68M50 49V77";
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF1BD" />
          <stop offset=".5" stopColor="#E8CC82" />
          <stop offset="1" stopColor="#C9A55A" />
        </linearGradient>
      </defs>
      {FACETS.map(([p, c], i) => (
        <polygon key={i} points={pts(p)} fill={c} stroke="#EBD79C" strokeWidth=".9" strokeLinejoin="round" />
      ))}
      <path d={T} fill="none" stroke="#2A0C14" strokeWidth="10.5" strokeLinecap="round" />
      <path d={T} fill="none" stroke={`url(#${id})`} strokeWidth="6.5" strokeLinecap="round" />
      <g fill="#2A0C14" stroke="#F3DE9E" strokeWidth="1.8">
        <circle cx="32" cy="49" r="4" /><circle cx="68" cy="49" r="4" />
      </g>
      <circle cx="50" cy="77" r="4.4" fill="#F3DE9E" />
      <g fill="#2A0C14" stroke="#F3DE9E" strokeWidth="1.6">
        {[T1, T2, G[0], G[4]].map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="2.8" />)}
      </g>
    </svg>
  );
}
