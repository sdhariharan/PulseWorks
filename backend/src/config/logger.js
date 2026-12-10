import winston from "winston";

const logger = winston.createLogger({

    level: "http",

    format: winston.format.combine(
        winston.format.timestamp({
            format: "YYYY-MM-DD HH:mm:ss"
        }),

        winston.format.errors({
            stack: true
        }),

        winston.format.json()
    ),

    defaultMeta: {
        service: "pulse-ai-backend"
    },

    transports: [

        // Store only errors
        new winston.transports.File({
            filename: "logs/error.log",
            level: "error"
        }),

        // Store all configured log levels
        new winston.transports.File({
            filename: "logs/combined.log"
        }),

        // Display logs in terminal during development
        new winston.transports.Console({
            format: winston.format.combine(
                winston.format.colorize(),
                winston.format.simple()
            )
        })

    ]

});

export default logger;