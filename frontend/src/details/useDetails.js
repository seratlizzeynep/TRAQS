import { useEffect, useState } from "react";
import { get } from "../api.js";

// Rationale, acceptance criteria, tags and files of one object. null while loading or when they cannot be read.
export function useDetails(objectId) {
  const [details, setDetails] = useState(null);
  useEffect(() => {
    let current = true;
    setDetails(null);
    get(`/objects/${objectId}/details`).then((d) => current && d?.criteria && setDetails(d)).catch(() => {});
    return () => { current = false; };
  }, [objectId]);
  return [details, setDetails];
}
