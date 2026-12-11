import { useState } from "react";
import { getAvatarTone, getUserInitials } from "../utils/users";

/**
 * Circular user avatar displaying a profile image when available,
 * falling back cleanly to color-coded user initials.
 */
const UserAvatar = ({
    name = "",
    email = "",
    avatar = "",
    seed = "",
    size = "sm",
    isMissing = false,
}) => {
    const [failedUrl, setFailedUrl] = useState("");
    const trimmedAvatar = typeof avatar === "string" ? avatar.trim() : "";
    const showImage = Boolean(trimmedAvatar) && failedUrl !== trimmedAvatar;

    const initials = getUserInitials(name, email);
    const tone = getAvatarTone(seed || email || name, isMissing);

    return (
        <span
            className={`user-avatar user-avatar-${size} ${
                isMissing ? "is-missing" : ""
            }`}
            style={
                showImage
                    ? undefined
                    : {
                          backgroundColor: tone.bg,
                          color: tone.fg,
                      }
            }
            aria-hidden="true"
        >
            {showImage ? (
                <img
                    src={trimmedAvatar}
                    alt={name || email || "User avatar"}
                    className="user-avatar-img"
                    loading="lazy"
                    onError={() => setFailedUrl(trimmedAvatar)}
                />
            ) : (
                <span className="user-avatar-initials">{initials}</span>
            )}
        </span>
    );
};

export default UserAvatar;
