import { useEffect, useMemo, useRef, useState } from "react";
import UserAvatar from "./UserAvatar";
import { getCurrentStoredUser, normalizeUserOption } from "../utils/users";

/**
 * Searchable SaaS-style user selector for task ownership.
 */
const OwnerSelect = ({
    users = [],
    selectedOwnerId = "",
    selectedOwnerName = "",
    isMissingOwner = false,
    onChange,
    loading = false,
    error = "",
    onRetry,
    disabled = false,
    placeholder = "Select an owner",
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [highlightedIndex, setHighlightedIndex] = useState(0);

    const containerRef = useRef(null);
    const searchInputRef = useRef(null);
    const listRef = useRef(null);

    const currentUser = useMemo(() => getCurrentStoredUser(), []);
    const currentUserId = currentUser?._id ? String(currentUser._id) : "";

    const normalizedUsers = useMemo(
        () =>
            (Array.isArray(users) ? users : [])
                .map(normalizeUserOption)
                .filter((u) => u && !u.isMissing),
        [users]
    );

    const selectedUser = useMemo(() => {
        if (selectedOwnerId) {
            const byId = normalizedUsers.find(
                (u) => u._id === String(selectedOwnerId)
            );
            if (byId) return byId;
        }
        if (selectedOwnerName) {
            const byName = normalizedUsers.find(
                (u) => u.name === selectedOwnerName
            );
            if (byName) return byName;
        }
        return null;
    }, [normalizedUsers, selectedOwnerId, selectedOwnerName]);

    const filteredUsers = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
        if (!query) return normalizedUsers;

        return normalizedUsers.filter(
            (u) =>
                u.name.toLowerCase().includes(query) ||
                u.email.toLowerCase().includes(query)
        );
    }, [normalizedUsers, searchQuery]);

    useEffect(() => {
        if (!isOpen) return undefined;

        const handleOutsideClick = (event) => {
            if (
                containerRef.current &&
                !containerRef.current.contains(event.target)
            ) {
                setIsOpen(false);
                setSearchQuery("");
                setHighlightedIndex(0);
            }
        };

        document.addEventListener("mousedown", handleOutsideClick);
        return () => {
            document.removeEventListener("mousedown", handleOutsideClick);
        };
    }, [isOpen]);

    useEffect(() => {
        if (isOpen) {
            requestAnimationFrame(() => {
                searchInputRef.current?.focus();
            });
        }
    }, [isOpen]);

    const closeDropdown = () => {
        setIsOpen(false);
        setSearchQuery("");
        setHighlightedIndex(0);
    };

    const handleSelectUser = (user) => {
        onChange?.(user);
        closeDropdown();
    };

    const handleToggle = () => {
        if (disabled) return;
        if (isOpen) {
            closeDropdown();
        } else {
            setHighlightedIndex(0);
            setIsOpen(true);
        }
    };

    const handleKeyDown = (event) => {
        if (disabled) return;

        if (!isOpen) {
            if (
                event.key === "Enter" ||
                event.key === " " ||
                event.key === "ArrowDown"
            ) {
                event.preventDefault();
                setHighlightedIndex(0);
                setIsOpen(true);
            }
            return;
        }

        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            closeDropdown();
            return;
        }

        if (event.key === "ArrowDown") {
            event.preventDefault();
            setHighlightedIndex((prev) =>
                filteredUsers.length === 0
                    ? 0
                    : (prev + 1) % filteredUsers.length
            );
            return;
        }

        if (event.key === "ArrowUp") {
            event.preventDefault();
            setHighlightedIndex((prev) =>
                filteredUsers.length === 0
                    ? 0
                    : (prev - 1 + filteredUsers.length) % filteredUsers.length
            );
            return;
        }

        if (event.key === "Enter" && filteredUsers[highlightedIndex]) {
            event.preventDefault();
            handleSelectUser(filteredUsers[highlightedIndex]);
        }
    };

    const displayName =
        selectedUser?.name ||
        selectedOwnerName ||
        (loading ? "Loading users..." : placeholder);

    const hasFallbackDisplay = !selectedUser && Boolean(selectedOwnerName);

    return (
        <div
            ref={containerRef}
            className={`owner-select ${isOpen ? "is-open" : ""} ${
                disabled ? "is-disabled" : ""
            }`}
            onKeyDown={handleKeyDown}
        >
            <button
                type="button"
                className="owner-select-trigger"
                onClick={handleToggle}
                disabled={disabled}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
            >
                <span className="owner-select-trigger-content">
                    {(selectedUser || hasFallbackDisplay) && (
                        <UserAvatar
                            name={displayName}
                            email={selectedUser?.email || ""}
                            avatar={selectedUser?.avatar || ""}
                            seed={selectedUser?._id || displayName}
                            size="xs"
                            isMissing={isMissingOwner || hasFallbackDisplay}
                        />
                    )}
                    <span className="owner-select-trigger-text">
                        <span
                            className={`owner-select-trigger-name ${
                                !selectedUser && !hasFallbackDisplay
                                    ? "is-placeholder"
                                    : ""
                            }`}
                        >
                            {displayName}
                        </span>
                        {selectedUser?.email && (
                            <span className="owner-select-trigger-email">
                                {selectedUser.email}
                            </span>
                        )}
                        {hasFallbackDisplay && (
                            <span className="owner-select-missing-tag">
                                Unavailable
                            </span>
                        )}
                    </span>
                </span>

                <svg
                    className="owner-select-chevron"
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                >
                    <path
                        d="M4 6L8 10L12 6"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            </button>

            {isOpen && (
                <div className="owner-select-dropdown" role="presentation">
                    <div className="owner-select-search-wrap">
                        <svg
                            className="owner-select-search-icon"
                            width="14"
                            height="14"
                            viewBox="0 0 16 16"
                            fill="none"
                            aria-hidden="true"
                        >
                            <circle
                                cx="7"
                                cy="7"
                                r="5"
                                stroke="currentColor"
                                strokeWidth="1.5"
                            />
                            <path
                                d="M11 11L14 14"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                            />
                        </svg>
                        <input
                            ref={searchInputRef}
                            type="text"
                            className="owner-select-search"
                            placeholder="Search by name or email..."
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setHighlightedIndex(0);
                            }}
                            aria-label="Search owners"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                className="owner-select-clear"
                                onClick={() => {
                                    setSearchQuery("");
                                    setHighlightedIndex(0);
                                    searchInputRef.current?.focus();
                                }}
                                aria-label="Clear search"
                            >
                                ×
                            </button>
                        )}
                    </div>

                    <div
                        ref={listRef}
                        className="owner-select-options"
                        role="listbox"
                        aria-label="Available owners"
                    >
                        {loading && (
                            <div className="owner-select-state">
                                Loading users...
                            </div>
                        )}

                        {!loading && error && (
                            <div className="owner-select-state is-error">
                                <span>{error}</span>
                                {onRetry && (
                                    <button
                                        type="button"
                                        className="owner-select-retry"
                                        onClick={onRetry}
                                    >
                                        Retry
                                    </button>
                                )}
                            </div>
                        )}

                        {!loading && !error && filteredUsers.length === 0 && (
                            <div className="owner-select-state">
                                {normalizedUsers.length === 0
                                    ? "No registered users available."
                                    : `No users match "${searchQuery.trim()}".`}
                            </div>
                        )}

                        {!loading &&
                            !error &&
                            filteredUsers.map((user, index) => {
                                const isSelected =
                                    (selectedUser?._id &&
                                        selectedUser._id === user._id) ||
                                    (!selectedUser?._id &&
                                        selectedOwnerName === user.name);
                                const isHighlighted = index === highlightedIndex;
                                const isCurrentUser =
                                    Boolean(currentUserId) &&
                                    user._id === currentUserId;

                                return (
                                    <button
                                        key={user._id || user.email || user.name}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        className={`owner-select-option ${
                                            isSelected ? "is-selected" : ""
                                        } ${
                                            isHighlighted
                                                ? "is-highlighted"
                                                : ""
                                        }`}
                                        onMouseEnter={() =>
                                            setHighlightedIndex(index)
                                        }
                                        onClick={() => handleSelectUser(user)}
                                    >
                                        <UserAvatar
                                            name={user.name}
                                            email={user.email}
                                            avatar={user.avatar}
                                            seed={user._id || user.email}
                                            size="sm"
                                        />
                                        <span className="owner-select-option-meta">
                                            <span className="owner-select-option-name-row">
                                                <span className="owner-select-option-name">
                                                    {user.name}
                                                </span>
                                                {isCurrentUser && (
                                                    <span className="owner-select-you-badge">
                                                        You
                                                    </span>
                                                )}
                                            </span>
                                            {user.email && (
                                                <span className="owner-select-option-email">
                                                    {user.email}
                                                </span>
                                            )}
                                        </span>
                                        {isSelected && (
                                            <svg
                                                className="owner-select-check"
                                                width="15"
                                                height="15"
                                                viewBox="0 0 16 16"
                                                fill="none"
                                                aria-hidden="true"
                                            >
                                                <path
                                                    d="M3.5 8.5L6.5 11.5L12.5 5"
                                                    stroke="currentColor"
                                                    strokeWidth="1.8"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                />
                                            </svg>
                                        )}
                                    </button>
                                );
                            })}
                    </div>
                </div>
            )}
        </div>
    );
};

export default OwnerSelect;
