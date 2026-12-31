import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { get } from "../api.js";
import { useSection } from "../useSection.js";

// Between the header and the screen: whose it is, what it is called and what it is for, with the emblem.
export default function AppBanner() {
  const { projectId } = useParams();
  const { title, eyebrow, lead } = useSection();
  const [project, setProject] = useState(null);
  useEffect(() => {
    let current = true;
    setProject(null);
    if (projectId) get(`/projects/${projectId}`).then((p) => current && setProject(p)).catch(() => {});
    return () => { current = false; };
  }, [projectId]);
  return (
    <div className="hero">
      <div className="hero-text">
        <small>{eyebrow ?? project?.name}</small>
        {/* an opened module writes the way back and its own name here, in place of the title */}
        <span id="banner-slot" className="banner-crumb" />
        <strong>{title}</strong>
        {lead && <p>{lead}</p>}
      </div>
      <span className="hero-mark" aria-hidden="true"><img src="/brand.jpg" alt="" draggable="false" /></span>
    </div>
  );
}
