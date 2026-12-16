require("dotenv").config();
const fs = require("fs");
const path = require("path");
const http = require("http");
const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");

const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const API_BASE_URL = process.env.UID_API_BASE_URL || "https://bypass-web.jemii0046.workers.dev/api";
const API_KEY = process.env.UID_AUTH_KEY || "e0911e2e511cdec864e0d5a109270f8f44ea211e44c2ASHOP";
const BOOTSTRAP_OWNERS = (process.env.OWNER_IDS || "1378068938847424522,1334125871384100967")
  .split(",")
  .map(s => s.trim())
  .filter(Boolean);

const DATA_FILE = path.join(__dirname, "bot_data.json");

function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    }
  } catch (e) {}
  return {
    owners: [...BOOTSTRAP_OWNERS],
    resellerAdmins: [],
    resellers: [],
    uidsByUser: {}
  };
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

const db = loadData();

function isOwner(userId, guildOwnerId) {
  return userId === guildOwnerId || db.owners.includes(userId);
}

function isResellerAdmin(userId, guildOwnerId) {
  return isOwner(userId, guildOwnerId) || db.resellerAdmins.includes(userId);
}

function isReseller(userId, guildOwnerId) {
  return isResellerAdmin(userId, guildOwnerId) || db.resellers.includes(userId);
}

async function callUidApi(endpoint, payload) {
  const res = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: "POST",
    headers: {
      "X-API-KEY": API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { success: res.ok, message: text };
  }
}

const commands = [
  new SlashCommandBuilder()
    .setName("owner")
    .setDescription("Manage bot owners")
    .addSubcommand(sub =>
      sub.setName("add")
        .setDescription("Add a bot owner")
        .addUserOption(opt => opt.setName("user").setDescription("User to add as owner").setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName("remove")
        .setDescription("Remove a bot owner")
        .addUserOption(opt => opt.setName("user").setDescription("User to remove from owners").setRequired(true))
    ),

  new SlashCommandBuilder()
    .setName("reseller")
    .setDescription("Manage resellers and reseller admins")
    .addSubcommand(sub =>
      sub.setName("admin")
        .setDescription("Add a reseller admin")
        .addUserOption(opt => opt.setName("user").setDescription("User to add as reseller admin").setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName("admin-remove")
        .setDescription("Remove a reseller admin")
        .addUserOption(opt => opt.setName("user").setDescription("User to remove from reseller admins").setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName("add")
        .setDescription("Add a reseller")
        .addUserOption(opt => opt.setName("user").setDescription("User to add as reseller").setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName("remove")
        .setDescription("Remove a reseller")
        .addUserOption(opt => opt.setName("user").setDescription("User to remove from resellers").setRequired(true))
    ),

  new SlashCommandBuilder()
    .setName("uid")
    .setDescription("Manage whitelisted UIDs")
    .addSubcommand(sub =>
      sub.setName("add")
        .setDescription("Whitelist a UID")
        .addStringOption(opt => opt.setName("uid").setDescription("Player UID").setRequired(true))
        .addIntegerOption(opt => opt.setName("days").setDescription("Validity in days").setRequired(true).setMinValue(1))
    )
    .addSubcommand(sub =>
      sub.setName("remove")
        .setDescription("Remove a whitelisted UID")
        .addStringOption(opt => opt.setName("uid").setDescription("Player UID").setRequired(true))
    ),

  new SlashCommandBuilder()
    .setName("total-uid")
    .setDescription("Total UIDs whitelisted by a user")
    .addUserOption(opt => opt.setName("user").setDescription("User to check (defaults to you)").setRequired(false))
].map(c => c.toJSON());

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);
  const rest = new REST({ version: "10" }).setToken(DISCORD_TOKEN);
  try {
    await rest.put(Routes.applicationCommands(CLIENT_ID || client.user.id), { body: commands });
    console.log("Slash commands registered.");
  } catch (err) {
    console.error("Failed to register commands:", err);
  }
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const userId = interaction.user.id;
  const guildOwnerId = interaction.guild?.ownerId;
  const cmd = interaction.commandName;

  if (cmd === "owner") {
    if (!isOwner(userId, guildOwnerId)) {
      return interaction.reply({ content: "Only Owners can use this command.", ephemeral: true });
    }
    const sub = interaction.options.getSubcommand();
    const target = interaction.options.getUser("user");
    if (sub === "add") {
      if (!db.owners.includes(target.id)) db.owners.push(target.id);
      saveData(db);
      return interaction.reply({ content: `Added <@${target.id}> as Owner.` });
    }
    if (sub === "remove") {
      db.owners = db.owners.filter(id => id !== target.id);
      saveData(db);
      return interaction.reply({ content: `Removed <@${target.id}> from Owners.` });
    }
  }

  if (cmd === "reseller") {
    const sub = interaction.options.getSubcommand();
    const target = interaction.options.getUser("user");

    if (sub === "admin" || sub === "admin-remove") {
      if (!isOwner(userId, guildOwnerId)) {
        return interaction.reply({ content: "Only Owners can manage Reseller Admins.", ephemeral: true });
      }
      if (sub === "admin") {
        if (!db.resellerAdmins.includes(target.id)) db.resellerAdmins.push(target.id);
        saveData(db);
        return interaction.reply({ content: `Added <@${target.id}> as Reseller Admin.` });
      } else {
        db.resellerAdmins = db.resellerAdmins.filter(id => id !== target.id);
        saveData(db);
        return interaction.reply({ content: `Removed <@${target.id}> from Reseller Admins.` });
      }
    }

    if (sub === "add" || sub === "remove") {
      if (!isResellerAdmin(userId, guildOwnerId)) {
        return interaction.reply({ content: "Only Owners or Reseller Admins can manage Resellers.", ephemeral: true });
      }
      if (sub === "add") {
        if (!db.resellers.includes(target.id)) db.resellers.push(target.id);
        saveData(db);
        return interaction.reply({ content: `Added <@${target.id}> as Reseller.` });
      } else {
        db.resellers = db.resellers.filter(id => id !== target.id);
        saveData(db);
        return interaction.reply({ content: `Removed <@${target.id}> from Resellers.` });
      }
    }
  }

  if (cmd === "uid") {
    if (!isReseller(userId, guildOwnerId)) {
      return interaction.reply({ content: "You do not have permission to manage UIDs.", ephemeral: true });
    }
    await interaction.deferReply();
    const sub = interaction.options.getSubcommand();
    const uid = interaction.options.getString("uid").trim();

    if (sub === "add") {
      const days = interaction.options.getInteger("days");
      const res = await callUidApi("/uid/add", { uid, days });
      if (res.success) {
        if (!db.uidsByUser[userId]) db.uidsByUser[userId] = [];
        if (!db.uidsByUser[userId].includes(uid)) db.uidsByUser[userId].push(uid);
        saveData(db);
        const embed = new EmbedBuilder()
          .setColor(0x00ff88)
          .setTitle("UID Whitelisted")
          .addFields(
            { name: "UID", value: `\`${uid}\``, inline: true },
            { name: "Days", value: `${days}`, inline: true },
            { name: "By", value: `<@${userId}>`, inline: true }
          );
        return interaction.editReply({ embeds: [embed] });
      }
      return interaction.editReply({ content: `Failed: ${res.error || res.message || "Unknown error"}` });
    }

    if (sub === "remove") {
      const res = await callUidApi("/uid/remove", { uid });
      if (res.success) {
        if (db.uidsByUser[userId]) {
          db.uidsByUser[userId] = db.uidsByUser[userId].filter(u => u !== uid);
          saveData(db);
        }
        return interaction.editReply({ content: `UID \`${uid}\` removed successfully.` });
      }
      return interaction.editReply({ content: `Failed: ${res.error || res.message || "Unknown error"}` });
    }
  }

  if (cmd === "total-uid") {
    const target = interaction.options.getUser("user") || interaction.user;
    const list = db.uidsByUser[target.id] || [];
    const embed = new EmbedBuilder()
      .setColor(0x00aaff)
      .setTitle("Total Whitelisted UIDs")
      .setDescription(`User: <@${target.id}>\nTotal UIDs: **${list.length}**`);
    return interaction.reply({ embeds: [embed] });
  }
});

// Keep-alive HTTP server for Render Web Service
const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ status: "OK", bot: client.user?.tag || "starting" }));
}).listen(PORT, () => console.log(`Health server listening on ${PORT}`));

if (!DISCORD_TOKEN) {
  console.error("DISCORD_TOKEN is not set!");
} else {
  client.login(DISCORD_TOKEN);
}
