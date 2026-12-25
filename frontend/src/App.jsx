import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth.jsx";
import AppBanner from "./components/AppBanner.jsx";
import TopBar from "./components/TopBar.jsx";
import { useI18n } from "./i18n.jsx";
import { NAV_ITEMS } from "./nav.js";
import Administration from "./pages/Administration.jsx";
import Attributes from "./pages/Attributes.jsx";
import Assigned from "./pages/Assigned.jsx";
import Home from "./pages/Home.jsx";
import HomeLayout from "./pages/HomeLayout.jsx";
import ItemList from "./pages/ItemList.jsx";
import FirstPassword from "./pages/FirstPassword.jsx";
import Login from "./pages/Login.jsx";
import { AnalysisDashboard, ChangeRequest } from "./pages/Mockups.jsx";
import ObjectDetail from "./pages/ObjectDetail.jsx";
import ModuleTree from "./pages/ModuleTree.jsx";
import Placeholder from "./pages/Placeholder.jsx";
import ProjectLayout from "./pages/ProjectLayout.jsx";
import Projects from "./pages/Projects.jsx";
import Traceability from "./pages/Traceability.jsx";

function Shell() {
  const home = useLocation().pathname === "/"; // the start screen brings its own banner and menu
  return (
    <>
      <TopBar />
      {!home && <AppBanner />}
      <main className="main">
        <Outlet />
      </main>
    </>
  );
}

export default function App() {
  const { user, ready } = useAuth();
  const { t } = useI18n();
  if (!ready) return <p className="center">{t("common.loading")}</p>;
  if (!user) return <Login />;
  if (user.must_change_password) return <FirstPassword />;
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={<Home />} />
        <Route element={<HomeLayout />}>
          <Route path="/projects" element={<Projects />} />
        </Route>
        <Route path="/projects/:projectId" element={<ProjectLayout />}>
          <Route index element={<Navigate to="modules" replace />} />
          <Route path="modules" element={<ModuleTree />} />
          <Route path="modules/:moduleId" element={<ModuleTree />} />
          <Route path="objects/:objectId" element={<ObjectDetail />} />
          <Route path="requirements" element={<ItemList key="requirements" kind="requirements" />} />
          <Route path="requirements/:level" element={<ItemList key="requirements" kind="requirements" />} />
          <Route path="tests" element={<ItemList key="tests" kind="tests" />} />
          <Route path="tests/:level" element={<ItemList key="tests" kind="tests" />} />
          <Route path="assigned" element={<Assigned />} />
          <Route path="changes" element={<ChangeRequest />} />
          <Route path="analysis" element={<AnalysisDashboard />} />
          <Route path="traceability" element={<Traceability />} />
          <Route path="admin" element={<Administration />} />
          <Route path="attributes" element={<Attributes />} />
          {NAV_ITEMS.filter((i) => i.key === "baselines").map((i) => (
            <Route key={i.key} path={i.path} element={<Placeholder titleKey={i.labelKey} />} />
          ))}
        </Route>
        <Route path="*" element={<p>{t("common.notFound")}</p>} />
      </Route>
    </Routes>
  );
}
