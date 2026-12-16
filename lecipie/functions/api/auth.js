const encoder = new TextEncoder();

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=UTF-8" },
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  const db = env.DB;

  if (!db) {
    return jsonRes({ error: "D1 database binding 'DB' is not configured." }, 500);
  }

  if (request.method === "GET") {
    const url = new URL(request.url);
    const username = (url.searchParams.get("username") || "").trim();
    if (!username) {
      return jsonRes({ user: null });
    }
    const row = await db
      .prepare("SELECT username, nickname, created_at FROM users WHERE LOWER(username) = LOWER(?)")
      .bind(username)
      .first();
    return jsonRes({ user: row || null });
  }

  if (request.method === "POST") {
    const body = await request.json().catch(() => null);
    if (!body) return jsonRes({ error: "Invalid JSON" }, 400);

    const action = body.action;

    if (action === "register") {
      const username = String(body.username || "").trim();
      const password = String(body.password || "");
      const nickname = String(body.nickname || "").trim();

      if (!username || !password || !nickname) {
        return jsonRes({ error: "username、パスワード、ニックネームは必須です。" }, 400);
      }

      const dupUser = await db
        .prepare("SELECT username FROM users WHERE LOWER(username) = LOWER(?)")
        .bind(username)
        .first();
      if (dupUser) {
        return jsonRes({ error: `username「${username}」はすでに存在しているため使用できません。` }, 409);
      }

      const dupNick = await db
        .prepare("SELECT nickname FROM users WHERE LOWER(nickname) = LOWER(?)")
        .bind(nickname)
        .first();
      const defaultNick = await db
        .prepare("SELECT creator FROM recipes WHERE LOWER(creator) = LOWER(?) AND is_default = 1")
        .bind(nickname)
        .first();

      if (dupNick || defaultNick) {
        return jsonRes({ error: `ニックネーム「${nickname}」はすでに存在しているため使用できません。` }, 409);
      }

      const passwordHash = await sha256Hex(password);
      const createdAt = Date.now();

      await db
        .prepare("INSERT INTO users (username, password_hash, nickname, created_at) VALUES (?, ?, ?, ?)")
        .bind(username, passwordHash, nickname, createdAt)
        .run();

      return jsonRes({
        user: { username, nickname, created_at: createdAt },
      });
    }

    if (action === "login") {
      const username = String(body.username || "").trim();
      const password = String(body.password || "");

      if (!username || !password) {
        return jsonRes({ error: "username とパスワードを入力してください。" }, 400);
      }

      const user = await db
        .prepare("SELECT username, password_hash, nickname, created_at FROM users WHERE LOWER(username) = LOWER(?)")
        .bind(username)
        .first();

      if (!user) {
        return jsonRes({ error: "username またはパスワードが正しくありません。" }, 401);
      }

      const inputHash = await sha256Hex(password);
      if (inputHash !== user.password_hash) {
        return jsonRes({ error: "username またはパスワードが正しくありません。" }, 401);
      }

      return jsonRes({
        user: {
          username: user.username,
          nickname: user.nickname,
          created_at: user.created_at,
        },
      });
    }

    if (action === "delete") {
      const username = String(body.username || "").trim();
      const confirmPhrase = String(body.confirmPhrase || "");
      const deleteRecipes = Boolean(body.deleteRecipes);

      if (confirmPhrase !== "私のアカウントを削除します。") {
        return jsonRes({ error: "確認フレーズが一致しません。" }, 400);
      }

      const user = await db
        .prepare("SELECT username, nickname FROM users WHERE LOWER(username) = LOWER(?)")
        .bind(username)
        .first();

      if (!user) {
        return jsonRes({ error: "対象ユーザーが見つかりません。" }, 404);
      }

      if (deleteRecipes) {
        await db
          .prepare("DELETE FROM recipes WHERE is_default = 0 AND (creator_username = ? OR creator = ?)")
          .bind(user.username, user.nickname)
          .run();
      }

      await db.prepare("DELETE FROM recipe_likes WHERE username = ?").bind(user.username).run();
      await db.prepare("DELETE FROM users WHERE username = ?").bind(user.username).run();

      return jsonRes({ deleted: true });
    }

    return jsonRes({ error: "Unknown action" }, 400);
  }

  return jsonRes({ error: "Method not allowed" }, 405);
}