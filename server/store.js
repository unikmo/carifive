"use strict";

const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

function openStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "carifive.sqlite"), { timeout: 5000 });
  db.exec(`
    CREATE TABLE IF NOT EXISTS records (
      kind TEXT NOT NULL,
      id TEXT NOT NULL,
      parent_id TEXT,
      created_at TEXT NOT NULL,
      body TEXT NOT NULL,
      PRIMARY KEY (kind, id)
    );
    CREATE TABLE IF NOT EXISTS uploads (
      id TEXT PRIMARY KEY,
      audit_id TEXT NOT NULL,
      name TEXT NOT NULL,
      bytes BLOB NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  const insert = db.prepare("INSERT OR REPLACE INTO records (kind, id, parent_id, created_at, body) VALUES (?, ?, ?, ?, ?)");
  const get = db.prepare("SELECT body FROM records WHERE kind = ? AND id = ?");
  const children = db.prepare("SELECT body FROM records WHERE kind = ? AND parent_id = ? ORDER BY created_at");
  const allKind = db.prepare("SELECT body FROM records WHERE kind = ? ORDER BY created_at DESC");

  function save(kind, id, body, parentId) {
    insert.run(kind, id, parentId || null, new Date().toISOString(), JSON.stringify(body));
    return body;
  }
  function load(kind, id) {
    const row = get.get(kind, id);
    return row ? JSON.parse(row.body) : null;
  }
  function list(kind, parentId) {
    return children.all(kind, parentId).map(function (row) { return JSON.parse(row.body); });
  }
  function listAll(kind) {
    return allKind.all(kind).map(function (row) { return JSON.parse(row.body); });
  }
  const saveUpload = db.prepare("INSERT OR REPLACE INTO uploads (id, audit_id, name, bytes, created_at) VALUES (?, ?, ?, ?, ?)");
  const readUpload = db.prepare("SELECT id, audit_id, name, bytes, created_at FROM uploads WHERE id = ?");

  return {
    save: save,
    load: load,
    list: list,
    listAll: listAll,
    saveUpload: function (id, auditId, name, bytes) {
      saveUpload.run(id, auditId, name, bytes, new Date().toISOString());
    },
    readUpload: function (id) {
      return readUpload.get(id) || null;
    },
    close: function () { db.close(); }
  };
}

module.exports = { openStore };
