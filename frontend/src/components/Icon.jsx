const PATHS = {
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5",
  gear: "M10.3 3h3.4l.5 2.4 1.5.9 2.3-.8 1.7 2.9-1.8 1.6v1.9l1.8 1.6-1.7 3-2.3-.8-1.5.900-.5 2.4h-3.4l-.5-2.4-1.5-.9-2.3.8-1.7-3 1.8-1.6v-1.9L4.3 8.4 6 5.5l2.3.8 1.5-.9zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6",
  palette: "M12 3a9 9 0 1 0 0 18c1.500 0 2-1 1.500-2.200c-.6-1.400.2-2.300 1.700-2.300H18a3 3 0 0 0 3-3C21 8 17 3 12 3zM7.500 12.500h.01M9.500 8h.01M14.500 7.500h.01M17 11h.01",
  shield: "M12 3 5 6v5c0 5 3 8.5 7 10c4-1.5 7-5 7-10V6zM9 12l2 2l4-4",
  key: "M8 11a4 4 0 1 0 0 8a4 4 0 0 0 0-8M11 12l9-9M16 7l3 3M14 9l2 2",
  users: "M9 5a3.500 3.500 0 1 0 0 7a3.500 3.500 0 0 0 0-7M3 20c0-3.500 2.700-5.500 6-5.500s6 2 6 5.500M17 6a3 3 0 0 1 0 6M18 15c2 .7 3 2.500 3 5",
  edit: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
  plus: "M12 5v14M5 12h14",
  more: "M12 5v.01M12 12v.01M12 19v.01",
  search: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14M16 16l4 4",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  doc: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  layers: "M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5",
  cube: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  filter: "M4 5h16l-6 8v6l-4-2v-4z",
  columns: "M4 5h16v14H4zM10 5v14M15 5v14",
  link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.500 2.500 3.500 5.500 3.500 9s-1 6.500-3.500 9c-2.500-2.500-3.500-5.500-3.500-9s1-6.500 3.500-9z",
  userPlus: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M19 7v6M16 10h6",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  check: "M5 12l4 4L19 6",
  trace: "M4 4h6v6H4zM14 14h6v6h-6zM10 7h7v7",
  swap: "M4 8h13l-3-3M20 16H7l3 3",
  flag: "M5 21V4h12l-2 4 2 4H5",
  chart: "M5 20V10M12 20V4M19 20v-7",
  open: "M14 4h6v6M20 4l-9 9M11 5H5v14h14v-6",
  chevronRight: "M9 6l6 6-6 6",
  chevronLeft: "M15 6l-6 6 6 6",
  alert: "M12 3l10 18H2zM12 10v5M12 18v.01",
  comment: "M4 5h16v11H9l-5 4z",
  pie: "M12 3a9 9 0 1 0 9 9h-9zM15 2.5a7 7 0 0 1 6.5 6.5H15z",
  checklist: "M3 6l2 2 3-3M3 13l2 2 3-3M3 20l2 2 3-3M12 6h9M12 13h9M12 20h9",
  logout: "M10 4H5v16h5M15 8l4 4-4 4M19 12H9",
  bell: "M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
  import: "M12 4v11M7 10l5 5 5-5M5 20h14",
  export: "M12 15V4M7 9l5-5 5 5M5 20h14",
};

export default function Icon({ name, size = 16 }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
