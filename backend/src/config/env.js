try {
    process.loadEnvFile(new URL("../../.env", import.meta.url));
} catch (err) {
    if (err.code !== "ENOENT") {
        throw err;
    }
}
