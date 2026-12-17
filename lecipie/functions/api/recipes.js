const DEFAULT_RECIPES = [
  {
    recipi_id: "lesi.S2zw6eAq2Gkx_sqfw",
    title: "チョコレートアイス餅",
    creator: "aomori.ch",
    creator_username: "system",
    category_name: "餅",
    tags: ["#choco", "#mochi"],
    youtube_url: "",
    tiktok_url: "",
    initial_likes: 24,
    is_default: 1,
    description: "切り餅と板チョコで簡単に作れる、もちもち濃厚な和洋折衷スイーツです。",
    time: "15分",
    servings: "4個分",
    ingredients: [
      { name: "切り餅", amount: "2個" },
      { name: "ブラック板チョコ", amount: "1枚（50g）" },
      { name: "牛乳", amount: "大さじ2" },
      { name: "ココアパウダー（仕上げ用）", amount: "適量" }
    ],
    steps: [
      "耐熱ボウルに1cm角に切った切り餅、割った板チョコ、牛乳を入れる。",
      "ふんわりラップをして電子レンジ（600W）で1分30秒加熱する。",
      "木べらやゴムベラで、餅の粒がなくなるまでよく練り混ぜる。",
      "ココアパウダーを敷いたバットに広げ、粗熱が取れたら冷蔵庫で30分冷やし、4等分に切る。"
    ],
    created_at: 1735689600000
  },
  {
    recipi_id: "lesi.99xK2pLm8Qwe_abcd",
    title: "チョコレートアイス餅",
    creator: "tokyo.sweets",
    creator_username: "system",
    category_name: "餅",
    tags: ["#choco", "#mochi", "#icecream"],
    youtube_url: "",
    tiktok_url: "",
    initial_likes: 12,
    is_default: 1,
    description: "市販のバニラアイスを求肥風のお餅で包んだ、雪見だいふく風アレンジ。",
    time: "20分",
    servings: "2個分",
    ingredients: [
      { name: "白玉粉", amount: "50g" },
      { name: "砂糖", amount: "20g" },
      { name: "水", amount: "80ml" },
      { name: "チョコアイス（市販）", amount: "1カップ" }
    ],
    steps: [
      "耐熱ボウルに白玉粉・砂糖・水を入れダマがなくなるまで混ぜる。",
      "600Wのレンジで1分加熱し混ぜ、さらに40秒加熱して透明感が出るまで練る。",
      "片栗粉を広げた台に出して2等分し、冷めたら丸めたチョコアイスを包む。"
    ],
    created_at: 1735689601000
  }
];

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=UTF-8" },
  });
}

function serializeRecipeRow(row, userLikedSet) {
  return {
    recipi_id: row.recipi_id,
    title: row.title,
    creator: row.creator,
    creatorUsername: row.creator_username || "",
    category_name: row.category_name,
    tags: JSON.parse(row.tags_json || "[]"),
    youtubeUrl: row.youtube_url || "",
    tiktokUrl: row.tiktok_url || "",
    description: row.description,
    time: row.cook_time,
    servings: row.servings,
    ingredients: JSON.parse(row.ingredients_json || "[]"),
    steps: JSON.parse(row.steps_json || "[]"),
    initialLikes: Number(row.initial_likes || 0),
    likeCount: Number(row.initial_likes || 0) + Number(row.db_like_count || 0),
    likedByMe: userLikedSet.has(row.recipi_id),
    isDefault: Number(row.is_default || 0) === 1,
    createdAt: Number(row.created_at || 0),
  };
}

async function ensureSeeded(db) {
  const countRow = await db.prepare("SELECT COUNT(*) AS cnt FROM recipes").first();
  if (Number(countRow?.cnt || 0) === 0) {
    for (const r of DEFAULT_RECIPES) {
      await db
        .prepare(`
          INSERT OR IGNORE INTO recipes (
            recipi_id, title, creator, creator_username, category_name,
            tags_json, youtube_url, tiktok_url, description, cook_time, servings, ingredients_json,
            steps_json, initial_likes, is_default, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .bind(
          r.recipi_id,
          r.title,
          r.creator,
          r.creator_username,
          r.category_name,
          JSON.stringify(r.tags),
          r.youtube_url,
          r.tiktok_url,
          r.description,
          r.time,
          r.servings,
          JSON.stringify(r.ingredients),
          JSON.stringify(r.steps),
          r.initial_likes,
          r.is_default,
          r.created_at
        )
        .run();
    }
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const db = env.DB;

  if (!db) {
    return jsonRes({ error: "D1 database binding 'DB' is not configured." }, 500);
  }

  await ensureSeeded(db);

  if (request.method === "GET") {
    const url = new URL(request.url);
    const id = (url.searchParams.get("id") || "").trim();
    const username = (url.searchParams.get("username") || "").trim();

    const userLikedSet = new Set();
    if (username) {
      const likedRows = await db
        .prepare("SELECT recipi_id FROM recipe_likes WHERE username = ?")
        .bind(username)
        .all();
      for (const lr of likedRows.results || []) {
        userLikedSet.add(lr.recipi_id);
      }
    }

    if (id) {
      const row = await db
        .prepare(`
          SELECT r.*,
            (SELECT COUNT(*) FROM recipe_likes rl WHERE rl.recipi_id = r.recipi_id) AS db_like_count
          FROM recipes r
          WHERE r.recipi_id = ?
        `)
        .bind(id)
        .first();

      return jsonRes({ recipe: row ? serializeRecipeRow(row, userLikedSet) : null });
    }

    const rows = await db
      .prepare(`
        SELECT r.*,
          (SELECT COUNT(*) FROM recipe_likes rl WHERE rl.recipi_id = r.recipi_id) AS db_like_count
        FROM recipes r
        ORDER BY r.is_default DESC, r.created_at DESC
      `)
      .all();

    const recipes = (rows.results || []).map((row) => serializeRecipeRow(row, userLikedSet));
    return jsonRes({ recipes });
  }

  if (request.method === "POST") {
    const body = await request.json().catch(() => null);
    if (!body) return jsonRes({ error: "Invalid JSON" }, 400);

    // .dat からの一括インポート
    if (Array.isArray(body.recipes)) {
      let imported = 0;
      for (const item of body.recipes) {
        if (!item || !item.recipi_id || !item.title) continue;
        await db
          .prepare(`
            INSERT OR REPLACE INTO recipes (
              recipi_id, title, creator, creator_username, category_name,
              tags_json, youtube_url, tiktok_url, description, cook_time, servings, ingredients_json,
              steps_json, initial_likes, is_default, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .bind(
            String(item.recipi_id),
            String(item.title),
            String(item.creator || "unknown"),
            String(item.creatorUsername || item.creator_username || ""),
            String(item.category_name || "未分類"),
            JSON.stringify(Array.isArray(item.tags) ? item.tags : []),
            String(item.youtubeUrl || item.youtube_url || "").trim(),
            String(item.tiktokUrl || item.tiktok_url || "").trim(),
            String(item.description || ""),
            String(item.time || "15分"),
            String(item.servings || "2人分"),
            JSON.stringify(Array.isArray(item.ingredients) ? item.ingredients : []),
            JSON.stringify(Array.isArray(item.steps) ? item.steps : []),
            Number(item.initialLikes ?? item.initial_likes ?? 0),
            item.isDefault ? 1 : 0,
            Number(item.createdAt ?? item.created_at ?? Date.now())
          )
          .run();
        imported++;
      }
      return jsonRes({ imported });
    }

    // 新規投稿（登録ユーザー限定）
    const username = String(body.username || "").trim();
    if (!username) {
      return jsonRes({ error: "レシピを投稿するにはユーザー登録が必要です。" }, 401);
    }

    const user = await db
      .prepare("SELECT username, nickname FROM users WHERE username = ?")
      .bind(username)
      .first();

    if (!user) {
      return jsonRes({ error: "有効なユーザーが見つかりません。" }, 401);
    }

    const recipe = {
      recipi_id: String(body.recipi_id || ""),
      title: String(body.title || "").trim(),
      creator: user.nickname,
      creator_username: user.username,
      category_name: String(body.category_name || "餅").trim(),
      tags: Array.isArray(body.tags) ? body.tags : [],
      youtube_url: String(body.youtubeUrl || body.youtube_url || "").trim(),
      tiktok_url: String(body.tiktokUrl || body.tiktok_url || "").trim(),
      description: String(body.description || "").trim(),
      time: String(body.time || "15分").trim(),
      servings: String(body.servings || "2人分").trim(),
      ingredients: Array.isArray(body.ingredients) ? body.ingredients : [],
      steps: Array.isArray(body.steps) ? body.steps : [],
      initial_likes: 0,
      is_default: 0,
      created_at: Date.now(),
    };

    if (!recipe.recipi_id || !recipe.title || !recipe.description) {
      return jsonRes({ error: "必須項目が不足しています。" }, 400);
    }

    await db
      .prepare(`
        INSERT INTO recipes (
          recipi_id, title, creator, creator_username, category_name,
          tags_json, youtube_url, tiktok_url, description, cook_time, servings, ingredients_json,
          steps_json, initial_likes, is_default, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        recipe.recipi_id,
        recipe.title,
        recipe.creator,
        recipe.creator_username,
        recipe.category_name,
        JSON.stringify(recipe.tags),
        recipe.youtube_url,
        recipe.tiktok_url,
        recipe.description,
        recipe.time,
        recipe.servings,
        JSON.stringify(recipe.ingredients),
        JSON.stringify(recipe.steps),
        recipe.initial_likes,
        recipe.is_default,
        recipe.created_at
      )
      .run();

    return jsonRes({ recipe }, 201);
  }

  if (request.method === "DELETE") {
    const url = new URL(request.url);
    const id = (url.searchParams.get("id") || "").trim();
    const username = (url.searchParams.get("username") || "").trim();

    if (!id || !username) {
      return jsonRes({ error: "id と username が必要です。" }, 400);
    }

    const target = await db
      .prepare("SELECT recipi_id, creator_username, is_default FROM recipes WHERE recipi_id = ?")
      .bind(id)
      .first();

    if (!target) {
      return jsonRes({ error: "レシピが見つかりません。" }, 404);
    }
    if (Number(target.is_default) === 1) {
      return jsonRes({ error: "初期レシピは削除できません。" }, 403);
    }
    if (target.creator_username !== username) {
      return jsonRes({ error: "自分の投稿のみ削除できます。" }, 403);
    }

    await db.prepare("DELETE FROM recipe_likes WHERE recipi_id = ?").bind(id).run();
    await db.prepare("DELETE FROM recipes WHERE recipi_id = ?").bind(id).run();

    return jsonRes({ deleted: true });
  }

  return jsonRes({ error: "Method not allowed" }, 405);
}