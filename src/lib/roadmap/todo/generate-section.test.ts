import { describe, expect, it } from "vitest";
import {
	parseTodoSectionModelJson,
	TodoSectionGenerationError,
} from "./generate-section";

describe("parseTodoSectionModelJson", () => {
	it("parses plain JSON", () => {
		const parsed = parseTodoSectionModelJson(
			`{"title":"A","taskTitle":"B","description":"Who: x","acceptanceCriteria":["c1"]}`,
		);
		expect(parsed.title).toBe("A");
		expect(parsed.taskTitle).toBe("B");
	});

	it("strips markdown fences", () => {
		const parsed = parseTodoSectionModelJson(`\`\`\`json
{"title":"Fenced","taskTitle":"T","description":"Who: x","acceptanceCriteria":["c1"]}
\`\`\``);
		expect(parsed.title).toBe("Fenced");
	});

	it("throws on malformed JSON", () => {
		expect(() =>
			parseTodoSectionModelJson(`{"title": "broken",`),
		).toThrow(TodoSectionGenerationError);
	});
});
