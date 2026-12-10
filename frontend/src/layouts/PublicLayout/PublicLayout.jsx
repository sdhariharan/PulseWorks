import { Navigate, Outlet } from "react-router-dom";
import "../../styles/PublicLayout.css";

const PublicLayout = ({ isLoggedIn }) => {
  if (isLoggedIn) {
    return <Navigate to="/tasks" replace />;
  }

  return (
    <div className="public-layout">
      <main className="public-content">
        <Outlet />
      </main>
    </div>
  );
};

export default PublicLayout;
