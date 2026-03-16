const { z } = require("zod");

function stripSchemaDialect(jsonSchema) {
  if (!jsonSchema || typeof jsonSchema !== "object") {
    return jsonSchema;
  }
  const { $schema: _ignored, ...rest } = jsonSchema;
  return rest;
}

function createToolAdapter({
  name,
  description,
  inputSchema,
  outputSchema,
  destructive = false,
  summarizeConfirmation = () => null,
  execute,
}) {
  return {
    name,
    description,
    destructive,
    inputSchema,
    outputSchema,
    summarizeConfirmation,
    declaration: {
      name,
      description,
      parametersJsonSchema: stripSchemaDialect(
        z.toJSONSchema(inputSchema, {
          io: "input",
          unrepresentable: "any",
        })
      ),
    },
    parseInput(rawArgs) {
      return inputSchema.parse(rawArgs || {});
    },
    validateOutput(result) {
      return outputSchema.parse(result);
    },
    async executeValidated(args, context) {
      return execute(args, context);
    },
    async run(rawArgs, context) {
      const args = inputSchema.parse(rawArgs || {});
      const result = await execute(args, context);
      return outputSchema.parse(result);
    },
  };
}

module.exports = {
  createToolAdapter,
};
