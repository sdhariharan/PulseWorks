import requireAuth from "../../src/middlewares/auth.js";
import jwt from "jsonwebtoken";
import "../../src/config/env.js";

describe("Testing Authentication Requirement Middleware", () => {

    let req;
    let res;
    let next;

    beforeEach(() => {

        req = {
            headers: {}
        };

        res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn()
        };

        next = jest.fn();

    });

    // TEST 1: AUTH HEADER IS MISSING

    test("Auth header is missing", () => {

        requireAuth(req, res, next);

        expect(res.status).toHaveBeenCalledWith(401);

        expect(res.json).toHaveBeenCalledWith({
            message: "Login required"
        });

        expect(next).not.toHaveBeenCalled();

    });


    // TEST 2: AUTH TOKEN IS INVALID

    test("Auth token is invalid", () => {

        req.headers.authorization = "Bearer invalid-token";

        requireAuth(req, res, next);

        expect(res.status).toHaveBeenCalledWith(401);

        expect(next).not.toHaveBeenCalled();

    });


    // TEST 3: AUTH TOKEN IS VALID

    test("Auth token is valid", () => {

        const token = jwt.sign(
            {
                userId: "123456789012345678901234"
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "1h"
            }
        );

        req.headers.authorization = `Bearer ${token}`;

        requireAuth(req, res, next);

        expect(next).toHaveBeenCalledTimes(1);

        expect(res.status).not.toHaveBeenCalled();

    });

});