export declare const TOOL_DEFINITIONS: ({
    type: "function";
    function: {
        name: string;
        description: string;
        parameters: {
            type: string;
            properties: {
                filePath: {
                    type: string;
                    description: string;
                };
                content: {
                    type: string;
                    description: string;
                };
                oldText?: undefined;
                newText?: undefined;
                dirPath?: undefined;
                command?: undefined;
            };
            required: string[];
        };
    };
} | {
    type: "function";
    function: {
        name: string;
        description: string;
        parameters: {
            type: string;
            properties: {
                filePath: {
                    type: string;
                    description: string;
                };
                oldText: {
                    type: string;
                    description: string;
                };
                newText: {
                    type: string;
                    description: string;
                };
                content?: undefined;
                dirPath?: undefined;
                command?: undefined;
            };
            required: string[];
        };
    };
} | {
    type: "function";
    function: {
        name: string;
        description: string;
        parameters: {
            type: string;
            properties: {
                filePath: {
                    type: string;
                    description: string;
                };
                content?: undefined;
                oldText?: undefined;
                newText?: undefined;
                dirPath?: undefined;
                command?: undefined;
            };
            required: string[];
        };
    };
} | {
    type: "function";
    function: {
        name: string;
        description: string;
        parameters: {
            type: string;
            properties: {
                dirPath: {
                    type: string;
                    description: string;
                };
                filePath?: undefined;
                content?: undefined;
                oldText?: undefined;
                newText?: undefined;
                command?: undefined;
            };
            required?: undefined;
        };
    };
} | {
    type: "function";
    function: {
        name: string;
        description: string;
        parameters: {
            type: string;
            properties: {
                command: {
                    type: string;
                    description: string;
                };
                filePath?: undefined;
                content?: undefined;
                oldText?: undefined;
                newText?: undefined;
                dirPath?: undefined;
            };
            required: string[];
        };
    };
})[];
export interface AgentStreamEvent {
    type: 'text' | 'tool_start' | 'tool_end';
    content?: string;
    tool?: string;
    args?: Record<string, any>;
    success?: boolean;
    message?: string;
}
export declare function executeTool(toolName: string, rawArgs: Record<string, any>, workspacePath?: string): {
    success: boolean;
    result: string;
};
