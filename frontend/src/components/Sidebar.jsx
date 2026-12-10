import { NavLink, useNavigate } from "react-router-dom";
import "../styles/Sidebar.css";

const Sidebar = ({ onLogout, workspaces = [], workspacesLoading = false }) => {
    const navigate = useNavigate();

    const handleLogout = () => {
        onLogout();
        navigate("/login", { replace: true });
    };

    return (
        <aside className="sidebar">
            <h2 className="sidebar-title">Pulse Works</h2>
            <nav className="sidebar-nav" aria-label="Main navigation">
                <div className="sidebar-group">
                    <span className="sidebar-section-label">Tasks</span>
                    <div className="sidebar-subnav">
                        <NavLink
                            to="/tasks/personal"
                            className={({ isActive }) =>
                                `sidebar-btn sidebar-subbtn ${isActive ? "active" : ""}`
                            }
                        >
                            Personal
                        </NavLink>

                        <NavLink
                            to="/tasks/collaborate"
                            end
                            className={({ isActive }) =>
                                `sidebar-btn sidebar-subbtn ${isActive ? "active" : ""}`
                            }
                        >
                            Collaborate
                        </NavLink>

                        {!workspacesLoading && workspaces.length > 0 && (
                            <div className="sidebar-workspace-list">
                                {workspaces.map((ws) => {
                                    const wsId = ws._id ?? ws.id;
                                    return (
                                        <NavLink
                                            key={wsId}
                                            to={`/tasks/collaborate/${wsId}`}
                                            className={({ isActive }) =>
                                                `sidebar-btn sidebar-workspace-btn ${
                                                    isActive ? "active" : ""
                                                }`
                                            }
                                            title={`${ws.name} (${ws.role})`}
                                        >
                                            <span className="sidebar-workspace-name">
                                                {ws.name}
                                            </span>
                                        </NavLink>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>

                <NavLink
                    to="/users"
                    className={({ isActive }) =>
                        `sidebar-btn ${isActive ? "active" : ""}`
                    }
                >
                    Users
                </NavLink>
            </nav>
            <button
                type="button"
                className="sidebar-btn sidebar-logout-btn"
                onClick={handleLogout}
            >
                Logout
            </button>
        </aside>
    );
};

export default Sidebar;
