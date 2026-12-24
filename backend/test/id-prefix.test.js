import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.js";

test("existing parts and test cases get their prefix once; requirements and deleted objects do not", () => {
  const dir = mkdtempSync(join(tmpdir(), "traqs-"));
  const path = join(dir, "t.db");
  try {
    let db = openDb(path);
    db.exec(`
      INSERT INTO projects (id, name) VALUES (1, 'P');
      INSERT INTO modules (id, project_id, name) VALUES (1, 1, 'M');
      INSERT INTO attribute_definitions (id, project_id, key, name, type) VALUES (1, 1, 'level', 'Level', 'enumeration');
      INSERT INTO objects (id, module_id, display_id, deleted_at) VALUES
        (1, 1, 'REQ-0001', NULL), (2, 1, 'REQ-0002', NULL), (3, 1, 'REQ-0003', NULL), (4, 1, 'REQ-0004', NULL), (5, 1, 'REQ-0005', '2026-01-01');
      INSERT INTO attribute_values (object_id, definition_id, value_text) VALUES (1, 1, 'DI'), (2, 1, 'SR'), (3, 1, 'TC');
      PRAGMA user_version = 0;
    `);
    db.close();
    const ids = () => db.prepare("SELECT display_id FROM objects ORDER BY id").all().map((o) => o.display_id);
    db = openDb(path);
    assert.deepEqual(ids(), ["NSN-0001", "REQ-0002", "TC-0003", "NSN-0004", "REQ-0005"]);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
