// Обновите существующее развёртывание через «Управление развертываниями».
// Свойства скрипта: GITHUB_REPO, GITHUB_TOKEN и JOIN_PHRASE для регистрации.
// Первый вход администратора: создайте activate:<profileId> со случайным
// одноразовым кодом от 20 символов и введите его вместе с PIN в форме входа.

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function identity_(user) {
  return String(user.profileId || user.deviceId || "").trim();
}

function ids_(user) {
  return Array.from(new Set([identity_(user), user.deviceId].concat(user.linkedDeviceIds || [])
    .map(function(id) { return String(id || "").trim(); }).filter(Boolean)));
}

function removed_(user, deleted) {
  return ids_(user).some(function(id) { return deleted.includes(id); });
}

function roster_(users) {
  var byId = new Map();
  users.forEach(function(user) {
    var id = identity_(user);
    if (!id) return;
    var old = byId.get(id);
    var latest = old && old.lastSeenMillis > user.lastSeenMillis ? old : user;
    var entry = Object.assign({}, latest, {profileId:id, isBlocked:!!(user.isBlocked || (old && old.isBlocked))});
    entry.linkedDeviceIds = Array.from(new Set(ids_(user).concat(old ? ids_(old) : [])))
      .filter(function(device) { return device !== id || device === entry.deviceId; });
    delete entry.pinHash;
    delete entry.phone;
    delete entry.session;
    byId.set(id, entry);
  });
  return Array.from(byId.values());
}

function doGet() {
  return json_({ok:true, apiVersion:4});
}

function sessionSignature_(props, id, expires, pin) {
  var version = props.getProperty("sessionVersion:" + id) || "";
  return digest_(props, id, "session:" + expires + ":" + version + ":" + pin);
}

function session_(props, id) {
  var expires = Date.now() + 90 * 86400000;
  var pin = props.getProperty("pin:" + id);
  return expires + "." + sessionSignature_(props, id, expires, pin);
}

function validSession_(props, user, session) {
  if (!user || user.isBlocked || !session) return false;
  var id = identity_(user);
  var pin = props.getProperty("pin:" + id);
  var parts = String(session).split(".");
  return !!pin && parts.length === 2 && Number(parts[0]) > Date.now() &&
    parts[1] === sessionSignature_(props, id, parts[0], pin);
}

function login_(props, users, data) {
  var key = String(data.login || data.profileId || "").trim();
  var user = users.find(function(u) { return identity_(u) === key; });
  if (!user) {
    var matches = users.filter(function(u) { return u.nickname.trim().toLowerCase() === key.toLowerCase(); });
    if (matches.length > 1) throw Error("Несколько профилей с этим позывным. Укажите ID или запросите QR у Штаба.");
    user = matches[0];
  }
  var denied = "Вход не подтверждён. Проверьте PIN или запросите QR привязки у Штаба.";
  if (!user || user.isBlocked || !/^[a-f0-9]{64}$/.test(data.pinHash)) throw Error(denied);
  var id = identity_(user);
  var now = Date.now();
  var attempts = JSON.parse(props.getProperty("attempts:" + id) || "{}");
  if (attempts.until > now && attempts.count >= 5) throw Error("Повторите вход через 15 минут");
  if (!attempts.until || attempts.until <= now) attempts = { count: 0, until: now + 900000 };
  var digest = digest_(props, id, data.pinHash);
  var activation = props.getProperty("activate:" + id);
  var deadline = Number(props.getProperty("expires:" + id));
  if (activation && activation.length >= 20 && data.activation === activation && (!deadline || deadline > now)) {
    props.setProperty("sessionVersion:" + id, Utilities.getUuid());
    props.setProperty("pin:" + id, digest);
    props.deleteProperty("activate:" + id);
    props.deleteProperty("expires:" + id);
  } else if (data.activation || props.getProperty("pin:" + id) !== digest) {
    attempts.count++;
    props.setProperty("attempts:" + id, JSON.stringify(attempts));
    throw Error(denied);
  }
  if (data.newPinHash && /^[a-f0-9]{64}$/.test(data.newPinHash)) {
    props.setProperty("sessionVersion:" + id, Utilities.getUuid());
    props.setProperty("pin:" + id, digest_(props, id, data.newPinHash));
  }
  props.deleteProperty("attempts:" + id);
  return json_({ok:true, user:user, session:session_(props, id)});
}

function digest_(props, id, hash) {
  var secret = props.getProperty("PIN_SECRET");
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty("PIN_SECRET", secret);
  }
  return Utilities.base64Encode(Utilities.computeHmacSha256Signature(id + ":" + hash, secret));
}

function issueActivation_(props, id) {
  var code = Utilities.getUuid();
  props.setProperty("activate:" + id, code);
  props.setProperty("expires:" + id, String(Date.now() + 15 * 60000));
  return json_({ok:true, activation:code});
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(12000)) return json_({ok:false, retry:true, error:"Штаб занят. Повторите запрос."});
  try {
    revisions_ = Object.create(null);
    var data = JSON.parse(e.postData.contents);
    var action = data.action;
    var props = PropertiesService.getScriptProperties();
    var repo = props.getProperty("GITHUB_REPO");
    var token = props.getProperty("GITHUB_TOKEN");
    var deleted = readGitHubJson_(repo, token, "deleted_users.json") || [];
    var raw = readGitHubJson_(repo, token, "users.json");
    if (!Array.isArray(raw) || !Array.isArray(deleted)) throw Error("Состав недоступен");
    var all = roster_(raw);
    var users = all.filter(function(u) { return !removed_(u, deleted); });
    var id = String(data.profileId || "");
    var target = users.find(function(u) { return identity_(u) === id; });
    if (action === "avatars") return json_({ok:true, avatars:users.map(function(u) { return u.avatarEmoji; }).filter(Boolean)});
    if (action === "pin_login") return login_(props, users, data);

    var actor = users.find(function(u) { return identity_(u) === data.actorId; });
    var admin = actor && ["MASTER","ADMIN"].includes(actor.role);
    if (action !== "register" && !validSession_(props, actor, data.session)) {
      return json_({ok:false, expired:true, error:"Войдите по PIN или QR-коду Штаба"});
    }
    if (action === "verify_session") return json_({ok:true, verified:true, role:actor.role});
    if (action === "template_publish") {
      if (!admin) throw Error("Требуются права администратора");
      var tpl = officialTemplate_(data.template);
      writeGitHubJson_(repo, token, "templates/" + tpl.id + ".json", tpl, "Publish template", true);
      return json_({ok:true, template:tpl});
    }
    if (action === "template_get") {
      if (!isTemplateId_(data.templateId)) throw Error("Некорректный шаблон");
      var file = templateRequest_(repo, token, "/" + data.templateId + ".json");
      if (file.getResponseCode() !== 200) throw Object.assign(Error("Ошибка загрузки шаблона"), {retry:true});
      return json_({ok:true, template:JSON.parse(file.getContentText("UTF-8"))});
    }
    if (action === "fetch_all") {
      var out = {ok:true, "users.json":users, "deleted_users.json":deleted};
      ["manifest.json","tasks.json","songs.json","guides.json","video_guides.json","ideas.json","polls.json"].forEach(function(path) {
        out[path] = readGitHubJson_(repo, token, path);
      });
      // A template catalog outage must not interrupt roster or task synchronization.
      try {
        out.templateIds = listTemplateIds_(repo, token);
      } catch (err) {
        out.templateIds = null;
      }
      return json_(out);
    }
    if (["user_delete","issue_activation","user_update","preset","invite"].includes(action) && !admin) {
      throw Error("Требуются права администратора");
    }
    if (action === "invite") {
      var invite = Utilities.getUuid();
      props.setProperty("invite", invite);
      props.setProperty("inviteUntil", String(Date.now() + 900000));
      return json_({ok:true, activation:invite});
    }
    if (action === "issue_activation") {
      if (!target || target.isBlocked) throw Error("Профиль недоступен");
      return issueActivation_(props, id);
    }
    if (action === "delete_self") {
      id = data.actorId;
      login_(props, users, {profileId:id, pinHash:data.pinHash});
    }
    if (action === "user_delete" || action === "delete_self") {
      if (!id || (action === "user_delete" && id === data.actorId)) throw Error("Выберите другой профиль");
      var victim = all.find(function(u) { return identity_(u) === id; });
      if (!victim && !deleted.includes(id)) throw Error("Профиль не найден");
      if (victim) {
        var others = users.filter(function(u) { return identity_(u) !== id; });
        if (["MASTER","ADMIN"].includes(victim.role) && !others.some(function(u) {
          return !u.isBlocked && ["MASTER","ADMIN"].includes(u.role);
        })) throw Error("Сначала назначьте другого администратора");
        var removed = ids_(victim).filter(function(key) {
          return !others.some(function(u) { return ids_(u).includes(key); });
        });
        if (!removed.includes(id)) throw Error("ID связан с другим профилем. Сверьте состав.");
        var updated = Array.from(new Set(deleted.concat(removed)));
        writeGitHubJson_(repo, token, "deleted_users.json", updated, "Revoke profile");
        writeGitHubJson_(repo, token, "users.json", others, "Remove roster member");
      }
      ["pin:", "activate:", "attempts:", "expires:", "sessionVersion:"].forEach(function(prefix) { props.deleteProperty(prefix + id); });
      return json_({ok:true, deleted:true, deletedId:id});
    }
    if (action === "user_update") {
      if (!target || id === data.actorId) throw Error("Выберите другой профиль");
      if (["MEMBER","TRUSTED","ADMIN"].includes(data.patch.role)) target.role = data.patch.role;
      if (typeof data.patch.isBlocked === "boolean") {
        target.isBlocked = data.patch.isBlocked;
        if (target.isBlocked) props.setProperty("sessionVersion:" + id, Utilities.getUuid());
      }
      writeGitHubJson_(repo, token, "users.json", users, "Update member permissions");
      return json_({ok:true, user:target});
    }
    if (["register","preset","ping_user"].includes(action)) {
      var input = data.user;
      var uid = identity_(input);
      var nick = String(input.nickname || "").trim();
      var creating = action !== "ping_user";
      if (!/^[\w-]{1,128}$/.test(uid) || !input.deviceId || nick.length < 2 || nick.length > 40) {
        throw Error("Проверьте данные профиля");
      }
      var validateProfileFields = creating || !data.presenceOnly;
      if (validateProfileFields) {
        if (typeof input.vkUrl === "string") {
          var vkClean = input.vkUrl.trim();
          if (vkClean && (vkClean.length > 300 || !/^https?:\/\/\S+$/i.test(vkClean))) {
            throw Error("Некорректная ссылка ВК (нужен http:// или https://)");
          }
        }
        if (typeof input.avatarPhotoDataUrl === "string") {
          var photo = input.avatarPhotoDataUrl;
          if (photo && (photo.length > 30000 || !/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(photo))) {
            throw Error("Некорректное или слишком большое фото профиля");
          }
        }
        if (typeof input.phoneEncrypted === "string" && input.phoneEncrypted.length > 512) {
          throw Error("Некорректный формат телефона");
        }
      }
      if (removed_({profileId:uid,deviceId:input.deviceId}, deleted)) throw Error("Профиль удалён");
      if (creating && users.some(function(u) { return identity_(u) === uid; })) throw Error("Профиль уже существует. Войдите по PIN.");
      if (!creating && uid !== data.actorId) throw Error("Профиль не совпадает");
      if (users.some(function(u) {
        return identity_(u) !== uid && (ids_(u).includes(input.deviceId) || ids_(u).includes(uid) ||
          ((creating || (!data.presenceOnly && nick !== actor.nickname)) && u.nickname.trim().toLowerCase() === nick.toLowerCase()));
      })) throw Error("Позывной или устройство уже заняты. Войдите по PIN.");
      if (creating && input.avatarEmoji && users.some(function(u) { return u.avatarEmoji === input.avatarEmoji; })) {
        throw Error("Эмодзи уже занят. Обновите список.");
      }
      if (action === "register") {
        var phrase = props.getProperty("JOIN_PHRASE");
        var invited = data.invite && data.invite === props.getProperty("invite") && Number(props.getProperty("inviteUntil")) > Date.now();
        if (!invited && (!phrase || data.phrase !== phrase)) throw Error("Проверьте кодовую фразу или приглашение");
        if (!/^[a-f0-9]{64}$/.test(data.pinHash)) throw Error("Введите PIN");
      }
      var member = creating ? {profileId:uid, role:"MEMBER", isBlocked:false} : actor;
      if (action === "preset" && ["ADMIN","TRUSTED"].includes(input.role)) member.role = input.role;
      member.linkedDeviceIds = Array.from(new Set((member.linkedDeviceIds || []).concat(input.deviceId)));
      member.deviceId = input.deviceId;
      if (!creating && data.presenceOnly) {
        member.lastSeenMillis = Date.now();
        writeGitHubJson_(repo, token, "users.json", users, "Link profile device");
        return json_({ok:true});
      }
      member.nickname = nick;
      member.lastSeenMillis = Date.now();
      ["avatarEmoji","avatarPhotoDataUrl","vkUrl","phoneEncrypted"].forEach(function(field) {
        if (typeof input[field] === "string") member[field] = input[field];
      });
      if (creating) users.unshift(member);
      writeGitHubJson_(repo, token, "users.json", users, "Save profile");
      if (action === "preset") return issueActivation_(props, uid);
      if (action === "register") {
        props.setProperty("pin:" + uid, digest_(props, uid, data.pinHash));
        if (invited) props.deleteProperty("invite");
        return json_({ok:true, user:member, session:session_(props, uid)});
      }
      return json_({ok:true, user:member});
    }
    if (["songs_replace","guides_replace","video_guides_replace","announcement_push"].includes(action) && !admin && actor.role !== "TRUSTED") {
      throw Error("Недостаточно прав");
    }
    if (action === "video_guides_replace" && Array.isArray(data.videoGuides)) {
      writeGitHubJson_(repo, token, "video_guides.json", data.videoGuides, "Update video guides");
    } else if (action === "task_claim" || action === "task_review_update") {
      updateJsonList_(repo, token, "tasks.json", function(list) {
        var inputTask = data.task || {};
        var task = list.find(function(t) { return t.id === (data.taskId || inputTask.id); });
        if (!task) throw Error("Обновите список задач");
        if (action === "task_claim") {
          if (task.assigneeProfileId || task.assigneeNickname || !["Свободна","OPEN"].includes(task.status)) {
            throw Error("Задача уже занята");
          }
          task.assigneeProfileId = data.actorId;
          task.assigneeNickname = actor.nickname;
          task.status = "Взял";
        } else {
          var version = Number(task.submissionVersion || 0);
          var submit = inputTask.reviewStatus === "PENDING_REVIEW";
          if (Number(inputTask.submissionVersion || 0) !== version + (submit ? 1 : 0)) throw Error("Обновите версию задания");
          if (submit) {
            var owner = task.assigneeProfileId ? task.assigneeProfileId === data.actorId : task.assigneeNickname === actor.nickname;
            if (!owner && !admin && actor.role !== "TRUSTED") throw Error("Сдать работу может исполнитель");
            if (["APPROVED","PENDING_REVIEW"].includes(task.reviewStatus) || task.status === "Готово") throw Error("Работа уже сдана");
            task.submissionVersion = version + 1;
            task.submissionComment = String(inputTask.submissionComment || "");
            task.submittedByProfileId = data.actorId;
            task.submittedAtMs = Date.now();
            task.vkPostUrl = String(inputTask.vkPostUrl || "");
          } else {
            if (!admin && actor.role !== "TRUSTED") throw Error("Проверку проводит Штаб");
            if (task.reviewStatus !== "PENDING_REVIEW" || !["APPROVED","CHANGES_REQUESTED"].includes(inputTask.reviewStatus)) throw Error("Обновите статус задания");
            task.reviewerComment = String(inputTask.reviewerComment || "").trim();
            if (inputTask.reviewStatus === "CHANGES_REQUESTED" && !task.reviewerComment) throw Error("Укажите необходимые правки");
            task.reviewedByNickname = actor.nickname;
            task.reviewedAtMs = Date.now();
          }
          task.reviewStatus = inputTask.reviewStatus;
          task.status = task.reviewStatus === "APPROVED" ? "Готово" : "В работе";
        }
        task.updatedAtMs = Date.now();
        return list;
      });
    } else if (action === "task_update" && data.task) {
      updateJsonList_(repo, token, "tasks.json", function(list) {
        var idx = list.findIndex(function(t) { return t.id === data.task.id; });
        var isPrivileged = admin || actor.role === "TRUSTED";
        var previous = list[idx] || {};
        if ((data.task.reviewStatus || "NONE") !== (previous.reviewStatus || "NONE") ||
            Number(data.task.submissionVersion || 0) !== Number(previous.submissionVersion || 0)) {
          throw Error("Статус проверки изменился. Обновите список задач");
        }
        if (!isPrivileged) {
          if (data.task.assigneeProfileId && String(data.task.assigneeProfileId) !== data.actorId) {
            throw Error("Недостаточно прав");
          }
          if (idx >= 0) {
            var existingTask = list[idx];
            var existingAssigneeId = String(existingTask.assigneeProfileId || "").trim();
            var existingAssigneeNick = String(existingTask.assigneeNickname || "").trim();
            if (existingAssigneeId && existingAssigneeId !== data.actorId) {
              throw Error("Недостаточно прав");
            }
            if (!existingAssigneeId && existingAssigneeNick &&
                existingAssigneeNick.toLowerCase() !== actor.nickname.trim().toLowerCase()) {
              throw Error("Недостаточно прав");
            }
          }
        }
        if (idx >= 0) list[idx] = data.task;
        else list.unshift(data.task);
        return list;
      });
    } else if (action === "task_delete" && data.taskId) {
      updateJsonList_(repo, token, "tasks.json", function(list) {
        var targetTask = list.find(function(t) { return t.id === data.taskId; });
        if (!targetTask) return list;
        var isAuthor = String(targetTask.createdBy || "").trim() === actor.nickname.trim();
        if (!admin && actor.role !== "TRUSTED" && !isAuthor) {
          throw Error("Недостаточно прав");
        }
        return list.filter(function(t) { return t.id !== data.taskId; });
      });
    } else if (action === "songs_replace" && Array.isArray(data.songs)) {
      writeGitHubJson_(repo, token, "songs.json", data.songs, "Update songs.json");
    } else if (action === "guides_replace" && Array.isArray(data.guides)) {
      writeGitHubJson_(repo, token, "guides.json", data.guides, "Update guides.json");
    } else if (action === "ideas_replace" && Array.isArray(data.ideas)) {
      var oldIdeas = readGitHubJson_(repo, token, "ideas.json");
      var oldIdeasList = Array.isArray(oldIdeas) ? oldIdeas : [];
      if (!admin && actor.role !== "TRUSTED") {
        assertMemberIdeasChange_(oldIdeasList, data.ideas, actor.nickname);
      }
      writeGitHubJson_(repo, token, "ideas.json", data.ideas, "Update ideas.json");
    } else if (action === "polls_replace" && Array.isArray(data.polls)) {
      var oldPolls = readGitHubJson_(repo, token, "polls.json");
      var oldPollsList = Array.isArray(oldPolls) ? oldPolls : [];
      if (!admin && actor.role !== "TRUSTED") {
        assertMemberPollsChange_(oldPollsList, data.polls, actor.nickname);
      }
      writeGitHubJson_(repo, token, "polls.json", data.polls, "Update polls.json");
    } else if (action === "announcement_push" && data.announcement) {
      var manifest = readGitHubJson_(repo, token, "manifest.json") || {};
      var existingAnn = Array.isArray(manifest.announcements) ? manifest.announcements : [];
      existingAnn = existingAnn.filter(function(item) { return item.id !== data.announcement.id; });
      existingAnn.unshift(data.announcement);
      manifest.announcements = existingAnn.slice(0, 30);
      writeGitHubJson_(repo, token, "manifest.json", manifest, "Push announcement");
    } else {
      throw Error("Неизвестная операция");
    }

    return json_({ok:true});
  } catch (err) {
    return json_({
      ok:false, retry:!!err.retry,
      error:err.retry ? "Ошибка записи или чтения GitHub. Повторите синхронизацию." : String(err.message || err)
    });
  } finally {
    lock.releaseLock();
  }
}


// Use the revision actually read by the current request for conditional updates.
var revisions_ = Object.create(null);

function readGitHubJson_(repo, token, path) {
  var url = "https://api.github.com/repos/" + repo + "/contents/" + path;
  var resp = UrlFetchApp.fetch(url, {
    headers: { "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json" },
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() === 404) {
    revisions_[path] = null;
    return null;
  }
  if (resp.getResponseCode() !== 200) throw Object.assign(Error("Ошибка чтения"), {retry:true});
  var body = JSON.parse(resp.getContentText());
  revisions_[path] = body.sha;
  var decoded = Utilities.newBlob(Utilities.base64Decode(body.content.replace(/\n/g, ""))).getDataAsString("UTF-8");
  return JSON.parse(decoded || "null");
}

function writeGitHubJson_(repo, token, path, data, msg, createOnly) {
  var url = "https://api.github.com/repos/" + repo + "/contents/" + path;
  var headers = { "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json" };
  if (!createOnly && !(path in revisions_)) readGitHubJson_(repo, token, path);
  var sha = createOnly ? null : revisions_[path];
  var payload = {
    message: msg || ("Avanpost update " + path),
    content: Utilities.base64Encode(JSON.stringify(data, null, 2), Utilities.Charset.UTF_8)
  };
  if (sha) payload.sha = sha;
  var result = UrlFetchApp.fetch(url, {
    method: "put", contentType: "application/json", headers: headers,
    payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  if (createOnly && [409,422].includes(result.getResponseCode())) throw Error("Шаблон уже опубликован. Обновите данные Штаба.");
  if (![200,201].includes(result.getResponseCode())) throw Object.assign(Error("Ошибка записи"), {retry:true});
}

function isTemplateId_(id) {
  return typeof id === "string" && /^custom_(png|grid)_\d{1,16}$/.test(id);
}

function officialTemplate_(tpl) {
  if (!tpl || !isTemplateId_(tpl.id) || typeof tpl.name !== "string" || !tpl.name.trim() ||
      typeof tpl.subtitle !== "string" || !["POST_COLLAGE","VK_CAROUSEL"].includes(tpl.mode) ||
      !Number.isInteger(tpl.slideCount) || tpl.slideCount < 1 || tpl.slideCount > 5 ||
      ![tpl.slideWidthPx, tpl.slideHeightPx].every(function(n) { return Number.isInteger(n) && n > 0 && n <= 5200; }) ||
      !Array.isArray(tpl.slots) || !tpl.slots.length || !tpl.slots.every(function(slot) {
        return slot && typeof slot.id === "string" && [slot.x, slot.y, slot.width, slot.height].every(Number.isFinite);
      }) || !Array.isArray(tpl.defaultTexts) || tpl.defaultTexts.length) {
    throw Error("Проверьте название и разметку шаблона");
  }
  if (tpl.id.startsWith("custom_png_") ?
      !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(tpl.overlayUrl || "") : !!tpl.overlayUrl) {
    throw Error("Для рамки нужен PNG с прозрачным фоном");
  }
  if (JSON.stringify(tpl).length > 12000000) throw Error("Уменьшите размер PNG и повторите публикацию");
  return Object.assign({}, tpl, {isOfficialTemplate:true, isUserCustomTemplate:false});
}

// Keep each PNG in its own file. Raw responses also work above the inline content limit.
function templateRequest_(repo, token, suffix) {
  return UrlFetchApp.fetch("https://api.github.com/repos/" + repo + "/contents/templates" + suffix, {
    headers: {Authorization:"Bearer " + token, Accept:suffix ? "application/vnd.github.raw+json" : "application/vnd.github+json"},
    muteHttpExceptions:true
  });
}

function listTemplateIds_(repo, token) {
  var response = templateRequest_(repo, token, "");
  if (response.getResponseCode() === 404) return [];
  if (response.getResponseCode() !== 200) throw Error("Шаблоны недоступны");
  return JSON.parse(response.getContentText()).map(function(entry) {
    return entry.name.replace(/\.json$/, "");
  }).filter(isTemplateId_).sort().reverse();
}

function sameOtherVotes_(oldVotes, newVotes, actorNick) {
  var normalize = function(arr) {
    return Array.from(new Set(
      (Array.isArray(arr) ? arr : [])
        .map(function(v) { return String(v || "").trim(); })
        .filter(function(v) { return v && v !== actorNick; })
    )).sort();
  };
  var a = normalize(oldVotes);
  var b = normalize(newVotes);
  if (a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function assertMemberIdeasChange_(oldList, newList, actorNick) {
  var oldById = new Map();
  oldList.forEach(function(item) {
    if (item && item.id) oldById.set(String(item.id), item);
  });
  var newById = new Map();
  newList.forEach(function(item) {
    if (!item || !item.id) throw Error("Некорректный формат идеи");
    var id = String(item.id);
    if (newById.has(id)) throw Error("Дубликат ID идеи");
    newById.set(id, item);
  });
  oldById.forEach(function(oldItem, id) {
    var nextItem = newById.get(id);
    if (!nextItem) {
      if (String(oldItem.author || "") !== actorNick) {
        throw Error("Недостаточно прав для удаления чужой идеи");
      }
      return;
    }
    if (String(oldItem.text || "") !== String(nextItem.text || "") ||
        String(oldItem.author || "") !== String(nextItem.author || "") ||
        Number(oldItem.createdAtMs || 0) !== Number(nextItem.createdAtMs || 0) ||
        String(oldItem.convertedTaskId || "") !== String(nextItem.convertedTaskId || "")) {
      throw Error("Недостаточно прав для изменения существующей идеи");
    }
  });
  newById.forEach(function(nextItem, id) {
    if (!oldById.has(id)) {
      if (String(nextItem.author || "") !== actorNick || nextItem.convertedTaskId) {
        throw Error("Недостаточно прав для добавления идеи от чужого имени");
      }
    }
  });
}

function assertMemberPollsChange_(oldList, newList, actorNick) {
  if (oldList.length !== newList.length) {
    throw Error("Недостаточно прав для создания или удаления опросов");
  }
  var oldById = new Map();
  oldList.forEach(function(p) {
    if (p && p.id) oldById.set(String(p.id), p);
  });
  var seenPollIds = new Set();
  newList.forEach(function(nextPoll) {
    if (!nextPoll || !nextPoll.id) throw Error("Некорректный формат опроса");
    var pollId = String(nextPoll.id);
    if (seenPollIds.has(pollId)) throw Error("Дубликат ID опроса");
    seenPollIds.add(pollId);
    var oldPoll = oldById.get(pollId);
    if (!oldPoll) throw Error("Недостаточно прав для создания или удаления опросов");
    if (String(oldPoll.question || "") !== String(nextPoll.question || "") ||
        String(oldPoll.createdBy || "") !== String(nextPoll.createdBy || "") ||
        Number(oldPoll.createdAtMs || 0) !== Number(nextPoll.createdAtMs || 0)) {
      throw Error("Недостаточно прав для изменения опроса");
    }
    var oldOpts = Array.isArray(oldPoll.options) ? oldPoll.options : [];
    var newOpts = Array.isArray(nextPoll.options) ? nextPoll.options : [];
    if (oldOpts.length !== newOpts.length) {
      throw Error("Недостаточно прав для изменения вариантов опроса");
    }
    var oldOptById = new Map();
    oldOpts.forEach(function(o) {
      if (o && o.id) oldOptById.set(String(o.id), o);
    });
    var seenOptIds = new Set();
    newOpts.forEach(function(nextOpt) {
      if (!nextOpt || !nextOpt.id) throw Error("Некорректный вариант опроса");
      var optId = String(nextOpt.id);
      if (seenOptIds.has(optId)) throw Error("Дубликат варианта опроса");
      seenOptIds.add(optId);
      var oldOpt = oldOptById.get(optId);
      if (!oldOpt || String(oldOpt.text || "") !== String(nextOpt.text || "")) {
        throw Error("Недостаточно прав для изменения вариантов опроса");
      }
      if (!sameOtherVotes_(oldOpt.votesBy, nextOpt.votesBy, actorNick)) {
        throw Error("Недостаточно прав для изменения чужих голосов");
      }
    });
  });
}

function updateJsonList_(repo, token, path, mutator) {
  var current = readGitHubJson_(repo, token, path);
  if (current !== null && !Array.isArray(current)) throw Error("Некорректный формат данных");
  var list = Array.isArray(current) ? current : [];
  var nextList = mutator(list);
  writeGitHubJson_(repo, token, path, nextList, "Avanpost bridge update " + path);
}
