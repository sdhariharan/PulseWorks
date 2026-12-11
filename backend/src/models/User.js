import mongoose from "mongoose"

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },
        passowrdhash: {
            type: String,
            required: true
        },
        role: {
            type: String,
            enum: ["admin", "member"],
            default: "member"
        },
        avatar: {
            type: String,
            default: "",
            trim: true
        }

    }
);

const User = mongoose.model("User", userSchema, "user");

export default User;


//add a sign up page using 