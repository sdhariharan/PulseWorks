import axios from "axios";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AUTH_API_URL } from "../api";

const Signup = () => {
  const [name, setName] = useState("");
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
      .post(`${AUTH_API_URL}/signup`, {
        name: name.trim(),
        email: email.trim(),
        password,
      })
      .then(() => {
        navigate("/login", { replace: true });
      })
      .catch((err) => {
        console.error(err);
        setError(
          err.response?.data?.message || "Failed to create account."
        );
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  };

  return (
    <section className="login-card">
      <div className="login-header">
        <p className="login-brand">Pulse Works</p>
        <h1>Sign up</h1>
        <p className="login-subtitle">
          Create your account to get started.
        </p>
      </div>

      <form className="login-form" onSubmit={handleSubmit}>
        <label className="login-field">
          <span>Name</span>
          <input
            type="text"
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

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
          <span>Create New Password</span>
          <input
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {error && <p className="auth-error">{error}</p>}

        <button type="submit" className="login-btn" disabled={isSubmitting}>
          {isSubmitting ? "Signing up..." : "Sign Up"}
        </button>

        <button
          type="button"
          className="secondary-btn"
          disabled={isSubmitting}
          onClick={() => navigate("/login")}
        >
          Back to Login
        </button>
      </form>
    </section>
  );
};

export default Signup;
