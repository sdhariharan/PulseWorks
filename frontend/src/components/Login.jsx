import axios from "axios";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AUTH_API_URL } from "../api";

const Login = ({ onLogin }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const handleSubmit = (event) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError("");

    axios
      .post(`${AUTH_API_URL}/login`, {
        email: email.trim(),
        password,
      })
      .then((res) => {
        if (res.data?.token) {
          localStorage.setItem("token", res.data.token);
        }
        if (res.data?.user) {
          localStorage.setItem(
            "user",
            JSON.stringify({
              _id: res.data.user._id,
              name: res.data.user.name,
              email: res.data.user.email,
            })
          );
        }
        onLogin();
        navigate("/tasks", { replace: true });
      })
      .catch((err) => {
        console.error(err);
        setError(err.response?.data?.message || "Failed to sign in.");
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  };

  return (
    <section className="login-card">
      <div className="login-header">
        <p className="login-brand">Pulse Works</p>
        <h1>Sign in</h1>
        <p className="login-subtitle">
          Sign in to access your workspace.
        </p>
      </div>

      <form className="login-form" onSubmit={handleSubmit}>
        <label className="login-field">
          <span>Email</span>
          <input
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>

        <label className="login-field">
          <span>Password</span>
          <input
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {error && <p className="auth-error">{error}</p>}

        <button type="submit" className="login-btn" disabled={isSubmitting}>
          {isSubmitting ? "Logging in..." : "Login"}
        </button>

        <button
          type="button"
          className="secondary-btn"
          disabled={isSubmitting}
          onClick={() => navigate("/signup")}
        >
          Sign Up
        </button>
      </form>
    </section>
  );
};

export default Login;
