import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import Icon from "./Icon.jsx";

// The way one level up, and the name of what is open, written into the banner above the screen.
// `titled` means the screen below has a heading of its own, so this one is only for the eye.
export default function BannerCrumb({ to, back, name, titled = false }) {
  // the banner is normally on the page already, so the heading is written there once, without moving
  const [slot, setSlot] = useState(() => document.getElementById("banner-slot"));
  useEffect(() => setSlot(document.getElementById("banner-slot")), []);
  const crumb = (
    <>
      <Link to={to} className="crumb-back"><Icon name="chevronLeft" /><span>{back}</span></Link>
      <h1 aria-hidden={titled || undefined}>{name}</h1>
    </>
  );
  if (slot) return createPortal(crumb, slot);
  return titled ? null : crumb;
}
