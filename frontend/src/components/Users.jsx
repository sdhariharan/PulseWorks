import "../styles/Card.css";

const users = [
    {
        id: 1,
        name: "Hariharan",
        role: "Frontend Developer",
        email: "hariharan@example.com",
        status: "Active",
        salary: 120000000
    },
    {
        id: 2,
        name: "Elavarasan",
        role: "Backend Developer",
        email: "elavarasan@example.com",
        status: "Offline",
        salary: 110000000
    },
    {
        id: 3,
        name: "Sanjay",
        role: "UI Designer",
        email: "sanjay@example.com",
        status: "Offline",
        salary: 130000000
    },
];

const Users = () => {
    return (
        <section className="tasks-container">
            <h1>Users</h1>

            <div className="tasks-grid">
                {users.map((user) => (
                    <article key={user.id} className="task-card">
                        <div className="task-card-header">
                            <h2>{user.name}</h2>
                            <span className="task-status">{user.status}</span>
                        </div>
                        <p>Role: {user.role}</p>
                        <p className="task-meta">Email: {user.email}</p>
                        <p className="task-meta">Salary: {user.salary}</p>
                    </article>
                ))}
            </div>
        </section>
    );
};

export default Users;
