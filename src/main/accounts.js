// Saved website logins. Rows and the sync account hold an `account_id` instead of
// their own copy of the user name and password.
const ACCOUNT_FIELDS = ['user_name', 'password'];

const usesAccounts = (flow) => ACCOUNT_FIELDS.every((f) => flow.field_list.includes(f));

function createStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_name TEXT NOT NULL,
      password TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const list = () => db.prepare('SELECT id, user_name, password FROM accounts ORDER BY user_name COLLATE NOCASE').all();
  const get = (id) => db.prepare('SELECT id, user_name, password FROM accounts WHERE id = ?').get(id);
  const insert = (userName, password) =>
    Number(
      db
        .prepare('INSERT INTO accounts (user_name, password, created_at) VALUES (?, ?, ?)')
        .run(userName, password, new Date().toISOString()).lastInsertRowid
    );

  // Returns { error } rather than throwing, so the message reaches the form.
  function save({ id, user_name, password }) {
    const userName = String(user_name || '').trim();
    if (!userName || !password) return { error: 'User name and password are both required.' };
    const clash = list().find((a) => a.user_name.toLowerCase() === userName.toLowerCase() && a.id !== id);
    if (clash) return { error: `"${clash.user_name}" is already saved.` };
    if (id) db.prepare('UPDATE accounts SET user_name = ?, password = ? WHERE id = ?').run(userName, password, id);
    else id = insert(userName, password);
    return get(id);
  }

  function usage(id) {
    const count = (sql) => db.prepare(sql).get(id).n;
    return (
      count("SELECT COUNT(*) AS n FROM entries WHERE json_extract(data, '$.account_id') = ?") +
      count("SELECT COUNT(*) AS n FROM flows WHERE json_extract(sync_account, '$.account_id') = ?")
    );
  }

  function remove(id) {
    const used = usage(id);
    if (used) return { error: `This user is used by ${used} row(s) or sync account(s). Change those first.` };
    db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
    return true;
  }

  // Fills in the user name and password for data that points at an account.
  function resolve(data) {
    const account = data.account_id ? get(data.account_id) : null;
    return account ? { ...data, user_name: account.user_name, password: account.password } : data;
  }

  // Logins typed directly into rows or the sync account, from before accounts.
  const inline = (data) => !data.account_id && data.user_name && data.password;

  function rows() {
    const read = (table, column) =>
      db
        .prepare(`SELECT id, ${column} AS json FROM ${table}`)
        .all()
        .map((r) => ({ table, column, id: r.id, data: JSON.parse(r.json || '{}') }))
        .filter((r) => inline(r.data));
    return [...read('entries', 'data'), ...read('flows', 'sync_account')];
  }

  const migrate = db.transaction(() => {
    for (const { table, column, id, data } of rows()) {
      const { user_name, password, ...rest } = data;
      const same = list().find((a) => a.user_name === user_name && a.password === password);
      rest.account_id = same ? same.id : insert(user_name, password);
      db.prepare(`UPDATE ${table} SET ${column} = ? WHERE id = ?`).run(JSON.stringify(rest), id);
    }
  });

  return { list, get, save, remove, resolve, migrate, needsMigration: () => rows().length > 0 };
}

module.exports = { ACCOUNT_FIELDS, usesAccounts, createStore };
