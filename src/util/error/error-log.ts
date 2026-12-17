// Import necessary modules and configurations.
import { CONFIG } from '../../config';
import { resolveTokenUrl } from '../../config/environment';
import { StorageUtil } from '../storage';
import * as winston from 'winston';

// Destructure Winston's format and transports, keeping it simple to avoid breaking tests.
const { format, transports: WinstonTransports } =
    winston as unknown as typeof winston;

// Public constant for backward-compatibility; not used for gating anymore.
// Consumers should rely on Winston levels through the logger.
export const UDALogLevel = 3;

// The error-only HTTP transport posts to <token service URL>logging/error. The URL is
// resolved when a log is written, so it follows UDAGlobalConfig.environment.
export function resolveLogTransportOptions(
    tokenUrl: string = resolveTokenUrl(),
): { host: string; port: number; path: string; ssl: boolean } | null {
    if (!tokenUrl) return null;
    try {
        const url = new URL(tokenUrl);
        const ssl = url.protocol === 'https:';
        const basePath = url.pathname.endsWith('/')
            ? url.pathname
            : url.pathname + '/';
        return {
            host: url.hostname,
            port: url.port ? Number(url.port) : ssl ? 443 : 80,
            path: basePath + 'logging/error',
            ssl,
        };
    } catch (e) {
        return { host: tokenUrl, port: 443, path: 'logging/error', ssl: true };
    }
}

// Define a type for supported Winston levels.
export type WinstonLevel =
    | 'error'
    | 'warn'
    | 'info'
    | 'http'
    | 'verbose'
    | 'debug'
    | 'silly';

// Resolve the minimum console log level from configuration or environment variables.
function resolveConsoleLevel(): WinstonLevel {
    // Get log level from config or environment variables, defaulting to "info".
    const cfgLvl = (CONFIG as { LOG_LEVEL?: WinstonLevel })?.LOG_LEVEL;
    const envLvl =
        (process.env.UDA_LOG_LEVEL as WinstonLevel | undefined) || undefined;
    const level = (cfgLvl || envLvl || 'info') as WinstonLevel;
    return level;
}

// Build a singleton logger to be shared by UDAConsoleLogger and UDAErrorLogger.
// It is rebuilt when the log URL changes (for example after a switch to TEST).
let sharedLogger: winston.Logger | null = null;
let sharedLoggerUrl: string | null = null;

// Function to get the shared logger instance, creating it if it doesn't exist.
function getLogger(): winston.Logger {
    const logUrl = resolveTokenUrl();
    // Return the existing logger if it was built for the current log URL.
    if (sharedLogger && sharedLoggerUrl === logUrl) return sharedLogger;
    sharedLoggerUrl = logUrl;

    // Check if the current environment is for testing.
    const isTestEnv = process.env.NODE_ENV === 'test';
    // Resolve the console log level.
    const consoleLevel = resolveConsoleLevel();

    // Define the transports for Winston.
    const tx: winston.transport[] = [
        new WinstonTransports.Console({ level: consoleLevel }),
    ];

    // Add HTTP transport for error level logs, but not in test environments and only if a host is present.
    const httpOptions = resolveLogTransportOptions(logUrl);
    if (!isTestEnv && WinstonTransports?.Http && httpOptions) {
        tx.push(
            new WinstonTransports.Http({
                level: 'error',
                ...httpOptions,
            }),
        );
    }

    // Create the logger with the defined level, format, and transports.
    sharedLogger = winston.createLogger({
        level: consoleLevel,
        // Combine timestamp and a custom printf format for log messages.
        format: format.combine(
            format.timestamp(),
            format.printf(
                ({
                    level,
                    message,
                    timestamp,
                }: {
                    level: string;
                    message: unknown;
                    timestamp?: unknown;
                }) => `${timestamp} [${level}] ${message}`,
            ),
        ),
        transports: tx,
    });
    // Return the newly created logger.
    return sharedLogger;
}

function safeStringify(value: unknown): string {
    if (typeof value === 'string') {
        return value;
    }
    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
}

// Console logger that supports both Winston level strings and legacy numeric levels.
export const UDAConsoleLogger = {
    /**
     * Logs messages using Winston, respecting the configured minimum console level.
     * Supports both Winston level strings and legacy numeric levels.
     * Numeric mapping: 1→info, 2→warn, 3→debug, 4→verbose (default is info).
     */
    info: function (mes: unknown, levelNumber: number = 0) {
        try {
            // Get the logger instance.
            const logger = getLogger();

            // Resolve the console log level.
            const consoleLevel: WinstonLevel = resolveConsoleLevel();

            // Log the message at the selected level.
            // The console transport will only emit if the level is at or above the configured console level.
            if (levelNumber >= Number(process.env.UDA_LOG_LEVELNumber || 1)) {
                (
                    logger as unknown as Record<
                        string,
                        ((msg: string) => void) | undefined
                    >
                )[consoleLevel]?.(safeStringify(mes));
            }
        } catch {
            // Logging must never crash callers.
        }
    },
};

// Error logger for sending error logs to the server and console.
export const UDAErrorLogger = {
    /**
     * Sends error logs to the server via HTTP transport and to the console,
     * subject to the minimum log level. By design, only errors are sent to the server.
     */
    error: async function (
        message: unknown,
        _exception: unknown = { message: 'Error' },
    ) {
        void _exception;
        try {
            // If the message is not a string, stringify it for better logging.
            const errorMessage = safeStringify(message);

            let finalMessage: string;

            try {
                // Retrieve user authentication data from storage.
                const rawAuthData: unknown = await StorageUtil.get(
                    CONFIG.USER_AUTH_DATA_KEY,
                    true,
                );
                const UDAUserAuthData = (
                    typeof rawAuthData === 'string'
                        ? JSON.parse(rawAuthData)
                        : rawAuthData
                ) as {
                    authData?: { id?: string | number };
                    authdata?: { id?: string | number };
                } | null;
                // Get the user ID from the authentication data.
                const userId =
                    UDAUserAuthData?.authData?.id ??
                    UDAUserAuthData?.authdata?.id;
                // Prepend the user ID to the message if it exists.
                if (userId) {
                    finalMessage =
                        'UserID: ' + userId + ' Error: ' + errorMessage;
                } else {
                    finalMessage = 'Error: ' + errorMessage;
                }
            } catch (e) {
                // If an error occurs while getting user data, format the message without user ID.
                finalMessage = 'Error: ' + errorMessage;
            }

            // Get the logger instance and log the error message.
            const logger = getLogger();
            logger.error(finalMessage);
        } catch {
            // Logging must never crash callers.
        }
    },
};
