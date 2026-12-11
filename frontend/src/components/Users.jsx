import { useCallback, useEffect, useMemo, useState } from "react";
import { userApi } from "../api";
import { getCurrentStoredUser, getUserId } from "../utils/users";
import UserAvatar from "./UserAvatar";
import "../styles/Card.css";

const formatRoleLabel = (role) =>
    role === "admin" ? "Admin" : "Member";

/**
 * Directory of real registered PulseWorks users fetched from MongoDB.
 */
const Users = () => {
    const token = localStorage.getItem("token");
    const currentUser = useMemo(() => getCurrentStoredUser(), []);
    const currentUserId = getUserId(currentUser);

    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(() => Boolean(token));
    const [error, setError] = useState(() =>
        token ? "" : "You are not logged in."
    );
    const [searchQuery, setSearchQuery] = useState("");

    const fetchUsers = useCallback(async () => {
        if (!token) {
            setUsers([]);
            setLoading(false);
            return;
        }

        setLoading(true);
        try {
            const list = await userApi.getUsers();
            setUsers(Array.isArray(list) ? list : []);
            setError("");
        } catch (err) {
            console.error("Failed to fetch users:", err);
            if (err.response?.status === 401) {
                setError("Authentication failed. Please log in again.");
            } else {
                setError(
                    err.response?.data?.message ||
                        "Failed to load registered users."
                );
            }
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        if (!token) return;
        let active = true;

        userApi
            .getUsers()
            .then((list) => {
                if (!active) return;
                setUsers(Array.isArray(list) ? list : []);
                setError("");
            })
            .catch((err) => {
                if (!active) return;
                console.error("Failed to fetch users:", err);
                if (err.response?.status === 401) {
                    setError("Authentication failed. Please log in again.");
                } else {
                    setError(
                        err.response?.data?.message ||
                            "Failed to load registered users."
                    );
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [token]);

    const filteredUsers = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
        if (!query) return users;

        return users.filter(
            (u) =>
                (u.name || "").toLowerCase().includes(query) ||
                (u.email || "").toLowerCase().includes(query) ||
                (u.role || "").toLowerCase().includes(query)
        );
    }, [users, searchQuery]);

    return (
        <section className="tasks-container">
            <div className="tasks-header">
                <div>
                    <h1>Users</h1>
                    <p className="tasks-subtitle">
                        Registered team members in PulseWorks
                    </p>
                </div>

                <div className="users-search-wrap">
                    <input
                        type="search"
                        className="users-search-input"
                        placeholder="Search by name or email..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        aria-label="Search registered users"
                    />
                </div>
            </div>

            {loading && <p className="task-message">Loading users...</p>}

            {!loading && error && (
                <div className="users-error-box" role="alert">
                    <p className="task-error">{error}</p>
                    <button
                        type="button"
                        className="workspace-secondary-btn"
                        onClick={fetchUsers}
                    >
                        Retry
                    </button>
                </div>
            )}

            {!loading && !error && filteredUsers.length === 0 && (
                <p className="task-message">
                    {users.length === 0
                        ? "No registered users found."
                        : `No users match "${searchQuery.trim()}".`}
                </p>
            )}

            {!loading && !error && filteredUsers.length > 0 && (
                <div className="tasks-grid">
                    {filteredUsers.map((user) => {
                        const userId = getUserId(user);
                        const isCurrentUser =
                            Boolean(currentUserId) && userId === currentUserId;

                        return (
                            <article
                                key={userId || user.email}
                                className="task-card user-directory-card"
                            >
                                <div className="task-card-header">
                                    <div className="user-card-identity">
                                        <UserAvatar
                                            name={user.name}
                                            email={user.email}
                                            avatar={user.avatar}
                                            seed={userId || user.email}
                                            size="md"
                                        />
                                        <div className="user-card-text">
                                            <div className="user-card-name-row">
                                                <h2>
                                                    {user.name || user.email}
                                                </h2>
                                                {isCurrentUser && (
                                                    <span className="owner-select-you-badge">
                                                        You
                                                    </span>
                                                )}
                                            </div>
                                            {user.email && (
                                                <p className="user-card-email">
                                                    {user.email}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <span
                                        className={`task-status ${
                                            user.role === "admin"
                                                ? "role-badge-admin"
                                                : "role-badge-member"
                                        }`}
                                    >
                                        {formatRoleLabel(user.role)}
                                    </span>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
};

export default Users;
