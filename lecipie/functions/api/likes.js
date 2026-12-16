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

  if (request.method !== "POST") {
    return jsonRes({ error: "Method not allowed" }, 405);
  }

  const body = await request.json().catch(() => null);
  const recipiId = String(body?.recipi_id || "").trim();
  const username = String(body?.username || "").trim();

  if (!recipiId || !username) {
    return jsonRes({ error: "いいねするにはユーザー登録が必要です。" }, 401);
  }

  const user = await db
    .prepare("SELECT username FROM users WHERE username = ?")
    .bind(username)
    .first();

  if (!user) {
    return jsonRes({ error: "有効なユーザーが見つかりません。" }, 401);
  }

  const existing = await db
    .prepare("SELECT recipi_id FROM recipe_likes WHERE recipi_id = ? AND username = ?")
    .bind(recipiId, username)
    .first();

  let liked;
  if (existing) {
    await db
      .prepare("DELETE FROM recipe_likes WHERE recipi_id = ? AND username = ?")
      .bind(recipiId, username)
      .run();
    liked = false;
  } else {
    await db
      .prepare("INSERT INTO recipe_likes (recipi_id, username, created_at) VALUES (?, ?, ?)")
      .bind(recipiId, username, Date.now())
      .run();
    liked = true;
  }

  const recipeRow = await db
    .prepare(`
      SELECT r.initial_likes,
        (SELECT COUNT(*) FROM recipe_likes rl WHERE rl.recipi_id = r.recipi_id) AS db_like_count
      FROM recipes r
      WHERE r.recipi_id = ?
    `)
    .bind(recipiId)
    .first();

  const likeCount = recipeRow
    ? Number(recipeRow.initial_likes || 0) + Number(recipeRow.db_like_count || 0)
    : (liked ? 1 : 0);

  return jsonRes({ liked, likeCount });
}