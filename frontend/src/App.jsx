import { useRef } from "react";
import { matchPath, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./auth.jsx";
import AppBanner from "./components/AppBanner.jsx";
import SiteNav from "./components/SiteNav.jsx";
import TopBar from "./components/TopBar.jsx";
import { useI18n } from "./i18n.jsx";
import { NAV_ITEMS } from "./nav.js";
import AdminPage from "./pages/AdminPage.jsx";
import Attributes from "./pages/Attributes.jsx";
import Assigned from "./pages/Assigned.jsx";
import ItemList from "./pages/ItemList.jsx";
import FirstPassword from "./pages/FirstPassword.jsx";
import Home from "./pages/Home.jsx";
import Intake from "./pages/Intake.jsx";
import Login from "./pages/Login.jsx";
import { AnalysisDashboard, ChangeRequest } from "./pages/Mockups.jsx";
import ObjectWindow from "./details/ObjectWindow.jsx";
import ModuleTree from "./pages/ModuleTree.jsx";
import Placeholder from "./pages/Placeholder.jsx";
import ProjectLayout from "./pages/ProjectLayout.jsx";
import Projects from "./pages/Projects.jsx";
import Traceability from "./pages/Traceability.jsx";

function Shell() {
  // the home page and the workspace carry the emblem in the top bar instead of the banner
  const { pathname } = useLocation();
  const outside = ["/", "/projects"].includes(pathname);
  // inside a project the menu takes the whole left side, with the emblem at its top
  const inProject = /^\/projects\/[^/]+/.test(pathname);
  // the home page keeps its own look, without the side menu
  const framed = !inProject && pathname !== "/";
  return (
    <div className={inProject ? "shell in-project" : framed ? "shell framed" : "shell"}>
      {framed && <SiteNav />}
      <TopBar />
      {!outside && <AppBanner />}
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}

export default function App() {
  const { user, ready } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  // An entry opens in a window over the page it was opened from, which stays as it was.
  const entry = matchPath("/projects/:projectId/objects/:objectId", location.pathname)?.params;
  const behind = useRef(null);
  if (!entry) behind.current = location;
  const page = !entry ? location
    : behind.current?.pathname.startsWith(`/projects/${entry.projectId}/`) ? behind.current
    : { ...location, pathname: `/projects/${entry.projectId}/requirements`, search: "", state: null };
  if (!ready) return <p className="center">{t("common.loading")}</p>;
  // signing in always starts at the home page, wherever the last session ended
  if (!user) return <Login onSignedIn={() => navigate("/", { replace: true })} />;
  if (user.must_change_password) return <FirstPassword />;
  return (
    <>
    <Routes location={page}>
      <Route element={<Shell />}>
        <Route path="/" element={<Home />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/projects/:projectId" element={<ProjectLayout />}>
          <Route index element={<Navigate to="modules" replace />} />
          <Route path="modules" element={<ModuleTree />} />
          <Route path="modules/:moduleId" element={<ModuleTree />} />
          <Route path="requirements" element={<ItemList key="requirements" kind="requirements" />} />
          <Route path="requirements/:level" element={<ItemList key="requirements" kind="requirements" />} />
          <Route path="tests" element={<ItemList key="tests" kind="tests" />} />
          <Route path="tests/:level" element={<ItemList key="tests" kind="tests" />} />
          <Route path="assigned" element={<Assigned />} />
          <Route path="intake" element={<Intake />} />
          <Route path="changes" element={<ChangeRequest />} />
          <Route path="analysis" element={<AnalysisDashboard />} />
          <Route path="traceability" element={<Traceability />} />
          <Route path="admin" element={<AdminPage />} />
          <Route path="attributes" element={<Attributes />} />
          {NAV_ITEMS.filter((i) => i.key === "baselines").map((i) => (
            <Route key={i.key} path={i.path} element={<Placeholder titleKey={i.labelKey} />} />
          ))}
        </Route>
        <Route path="*" element={<p>{t("common.notFound")}</p>} />
      </Route>
    </Routes>
    {entry && (
      <ObjectWindow key={entry.objectId} projectId={entry.projectId} objectId={entry.objectId} startTab={location.state?.tab}
        onOpen={(id) => navigate(`/projects/${entry.projectId}/objects/${id}`, { state: { tab: "map" } })}
        onClose={() => navigate({ pathname: page.pathname, search: page.search }, { replace: true })} />
    )}
    </>
  );
}
