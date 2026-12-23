import { SlashCommandBuilder, ChatInputCommandInteraction, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits, TextChannel, MessageFlags, ThreadChannel, ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, GuildChannel, ModalBuilder, TextInputBuilder, TextInputStyle, LabelBuilder, ModalMessageModalSubmitInteraction, ModalSubmitInteraction } from 'discord.js';
import ms from 'ms';
import { db, GiveawayRow } from '../../db';
import { endGiveaway, pickWinners } from '../../giveawayManager';
import { getSteamName } from '../../steamUtils';
import { sendKey } from '../..';

const STEAM_HOSTS = new Set([
  'store.steampowered.com',
  'steampowered.com',
  'steamcommunity.com',
  's.team', 
]);

export const data = new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Manage giveaways')
    .addSubcommand((sub) =>
        sub
            .setName('start')
            .setDescription('Start a new giveaway')
            .addStringOption((opt) =>
                opt.setName('duration').setDescription('e.g: 10m, 1h, 2d').setRequired(true)
            )
            .addIntegerOption((opt) =>
                opt.setName('winners').setDescription('Number of winners').setRequired(true)
            )
            .addStringOption((opt) =>
                opt.setName('prize').setDescription('Prize name (or Steam link)').setRequired(true)
            )
            .addBooleanOption((opt) =>
                opt.setName('is_game').setDescription('Is this giveaway for a game?').setRequired(true)
            )
            .addStringOption((opt) =>
                opt.setName('key').setDescription('Steam key(s) that automatically get(s) sent to the winner(s); For multiple, separate with a comma').setRequired(false)
            )
    )
    .addSubcommand((sub) =>
        sub
            .setName('create')
            .setDescription('Start a new giveaway using a UI form')
    )
    .addSubcommand((sub) =>
        sub
            .setName('end')
            .setDescription('End an active giveaway immediatly')
            .addStringOption((opt) =>
                opt.setName('message_id').setDescription("The giveaway's message ID").setRequired(true)
            )  
    )
    .addSubcommand((sub) =>
        sub
            .setName('reroll')
            .setDescription('Pick new winners for a giveaway')
            .addStringOption((opt) =>
                opt.setName('message_id').setDescription("The giveaway's message ID").setRequired(true)
            )
            .addIntegerOption((opt) =>
                opt.setName('winners').setDescription("Custom amount of new winners").setRequired(false)
            )
    );

export async function execute(interaction: ChatInputCommandInteraction) {
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'start') { await start(interaction); return;}
    if (subcommand === 'create') { await create(interaction); return;}
    if (subcommand === 'reroll') { await reroll(interaction); return;}
    if (subcommand === 'end') { await end(interaction); return;}
}

async function start(interaction: ChatInputCommandInteraction) {
    const durationStr = interaction.options.getString('duration', true);
    const winnerCount = interaction.options.getInteger('winners', true);
    const requiresSteam = interaction.options.getBoolean('is_game', true);
    const rawPrize = interaction.options.getString('prize', true);
    let steamKeyInput = interaction.options.getString('key', false);
    let steamKey;

    if (steamKeyInput && steamKeyInput.includes(",")) {
        steamKey = steamKeyInput
            .split(',')
            .map((item) => item.trim()) // Removes extra spaces around each item
            .filter((item) => item.length > 0); // Removes empty entries
    } else {
        steamKey = steamKeyInput
    }

    const appId = getSteamAppId(rawPrize);
    const steamInfo = appId ? await getSteamName(appId) : null;
    const prize = steamInfo !== null ? `[${steamInfo?.name}](https://s.team/a/${appId})` : rawPrize;

    let image = null;
    if (steamInfo !== null) {
        image = new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder({
            description: "Game Image",
            media: {
                url: steamInfo?.header_image
            }
        }))
    }

    const durationMs = parseDuration(durationStr);
    if (!durationMs || durationMs < 5000) {
        await interaction.reply({ content: 'Duration must be at least **5** seconds.', flags: MessageFlags.Ephemeral });
        return;
    }

    const endTime = Date.now() + durationMs;
    const endTimestamp = Math.floor(endTime / 1000);

    const embed = new ContainerBuilder()
        .setAccentColor(0x5865f2)
        .addTextDisplayComponents( new TextDisplayBuilder().setContent(`## ${prize}`) )
    
    if (image && image !== null) embed.addMediaGalleryComponents(image);
    
    embed.addTextDisplayComponents( new TextDisplayBuilder().setContent(
            `**Ends:** <t:${endTimestamp}:R> (<t:${endTimestamp}:f>)\n` +
            `**Hosted by:** <@${interaction.user.id}>\n` +
            `**Winners:** ${winnerCount}\n` +
            `**Entries:** 0`
        ))
    
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId('join_giveaway')
            .setLabel('Enter')
            .setEmoji('🎉')
            .setStyle(ButtonStyle.Primary)
    );

    embed.addActionRowComponents(row);

    if (!(interaction.channel instanceof TextChannel) && !(interaction.channel instanceof ThreadChannel)) {
        await interaction.reply({
            content: 'Giveaways can only be started in text channels or threads.',
            flags: MessageFlags.Ephemeral
        });
        return;
    }

    const message = await interaction.channel.send({
        flags: MessageFlags.IsComponentsV2 as const,
        components: [embed]
    });

    await interaction.reply({
        content: 'Giveaway started!',
        flags: MessageFlags.Ephemeral
    });

    db.prepare(
        `INSERT INTO giveaways (message_id, channel_id, guild_id, host, prize, steam_id, prize_image, requires_steam, key, winner_count, end_time, winners)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
        message.id, 
        interaction.channelId, 
        interaction.guildId!, 
        interaction.user.id, 
        prize,
        appId, 
        steamInfo?.header_image || null,
        requiresSteam? 1 : 0,
        steamKey?.toString() || null,
        winnerCount, 
        endTime,
        null
    );
}

export async function create(interaction: ChatInputCommandInteraction) {
    const modal = new ModalBuilder()
        .setCustomId('start_giveaway_modal')
        .setTitle('Start a Giveaway');

    const prizeLabel = new LabelBuilder()
        .setLabel("Prize Name (or a Steam link if it's a game)")
        .setTextInputComponent(
            new TextInputBuilder()
                .setCustomId('prize')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('e.g. https://store.steampowered.com/app/220/HalfLife_2/')
                .setRequired(true)
        );

    const durationLabel = new LabelBuilder()
        .setLabel('Duration')
        .setDescription('How long the giveaway will last for')
        .setTextInputComponent(
            new TextInputBuilder()
                .setCustomId('duration')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('1d')
                .setRequired(true)
        );

    const winnerCountLabel = new LabelBuilder()
        .setLabel('Number of Winners')
        .setTextInputComponent(
            new TextInputBuilder()
                .setCustomId('winner_count')
                .setStyle(TextInputStyle.Short)
                .setValue('1')
                .setRequired(true)
        );

    const steamKeyLabel = new LabelBuilder()
        .setLabel('Steam Key (Optional)')
        .setDescription('This will be delivered to the winners upon giveaway draw')
        .setTextInputComponent(
            new TextInputBuilder()
                .setCustomId('steam_key')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('XXXXX-XXXXX-XXXXX (separate with a comma and no spaces for multiple keys)')
                .setRequired(false)
        );

    modal.addLabelComponents(
        prizeLabel,
        durationLabel,
        winnerCountLabel,
        steamKeyLabel
    );

    await interaction.showModal(modal);
}

export async function modalSubmission(interaction: ModalSubmitInteraction) {
    if (!(interaction.channel instanceof TextChannel) && !(interaction.channel instanceof ThreadChannel)) {
        await interaction.reply({
            content: 'Giveaways can only be started in text channels or threads.',
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    const rawPrize = interaction.fields.getTextInputValue('prize');
    const durationStr = interaction.fields.getTextInputValue('duration');
    const winnerCount = parseInt(interaction.fields.getTextInputValue('winner_count'), 10);
    const steamKeyInput = interaction.fields.getTextInputValue('steam_key') || null;

    if (Number.isNaN(winnerCount) || winnerCount < 1) {
        await interaction.reply({
            content: 'There must be at least a single winner.',
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    const durationMs = parseDuration(durationStr);
    if (!durationMs || durationMs < 5000) {
        await interaction.reply({
            content: 'Duration must be at least **5** seconds.',
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    let steamKey;
    if (steamKeyInput && steamKeyInput.includes(',')) {
        steamKey = steamKeyInput
            .split(',')
            .map((item) => item.trim())
            .filter((item) => item.length > 0);
    } else {
        steamKey = steamKeyInput;
    }

    const appId = getSteamAppId(rawPrize);
    const requiresSteam = Boolean(appId);
    const steamInfo = appId ? await getSteamName(appId) : null;
    const prize = steamInfo !== null ? `[${steamInfo?.name}](https://s.team/a/${appId})` : rawPrize;

    let image = null;
    if (steamInfo !== null) {
        image = new MediaGalleryBuilder().addItems(
            new MediaGalleryItemBuilder({
                description: 'Game Image',
                media: {
                    url: steamInfo?.header_image,
                },
            })
        );
    }

    const endTime = Date.now() + durationMs;
    const endTimestamp = Math.floor(endTime / 1000);

    const embed = new ContainerBuilder()
        .setAccentColor(0x5865f2)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${prize}`));

    if (image && image !== null) embed.addMediaGalleryComponents(image);

    embed.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
            `**Ends:** <t:${endTimestamp}:R> (<t:${endTimestamp}:f>)\n` +
            `**Hosted by:** <@${interaction.user.id}>\n` +
            `**Winners:** ${winnerCount}\n` +
            `**Entries:** 0`
        )
    );

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId('join_giveaway')
            .setLabel('Enter')
            .setEmoji('🎉')
            .setStyle(ButtonStyle.Primary)
    );

    embed.addActionRowComponents(row);

    const message = await interaction.channel.send({
        flags: MessageFlags.IsComponentsV2 as const,
        components: [embed],
    });

    await interaction.editReply({
        content: 'Giveaway started!',
    });

    db.prepare(
        `INSERT INTO giveaways (message_id, channel_id, guild_id, host, prize, steam_id, prize_image, requires_steam, key, winner_count, end_time, winners)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
        message.id,
        interaction.channelId,
        interaction.guildId!,
        interaction.user.id,
        prize,
        appId,
        steamInfo?.header_image || null,
        requiresSteam ? 1 : 0,
        steamKey?.toString() || null,
        winnerCount,
        endTime,
        null
    );
}

async function reroll(interaction: ChatInputCommandInteraction) {
    const messageId = interaction.options.getString('message_id', true);
    let count = interaction.options.getInteger('winners', false);

    const giveaway = db
      .prepare('SELECT * FROM giveaways WHERE message_id = ?')
      .get(messageId) as GiveawayRow | undefined;
    
    if (!giveaway || giveaway.ended === 0) {
        await interaction.reply({
            content: 'Giveaway not found or has not ended yet.',
            flags: [ MessageFlags.Ephemeral ]
        });
        return;
    }

    if (interaction.user.id !== giveaway.host && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({
            content: "This isn't your giveaway.",
            flags: [ MessageFlags.Ephemeral ]
        });
        return;
    }

    if (count === null) {
        count = giveaway?.winner_count ?? null;
    }

    const winners = await pickWinners(messageId, count);
    if (winners.length === 0) {
        await interaction.reply({ content: 'No entrants to reroll from.', flags: [ MessageFlags.Ephemeral ]});
        return;
    }

    const winnerText = winners.map((w) => `<@${w.discord_id}>`).join(', ');
    
    if (interaction.channel instanceof TextChannel || interaction.channel instanceof ThreadChannel) {
        if (giveaway.prize.includes("https://s.team/a/")) { giveaway.prize = giveaway.prize.replace(/\(([^)]+)\)/g, '(<$1>)'); };
        
        await interaction.reply(
            `<@${interaction.user.id}> rerolled the giveaway. Congratulations ${winnerText}! You've won the **${giveaway.prize}**.`
        );

        sendKey(giveaway, winners);
    }
}

async function end(interaction: ChatInputCommandInteraction) {
    const messageId = interaction.options.getString('message_id', true);

    const giveaway = db
      .prepare('SELECT * FROM giveaways WHERE message_id = ?')
      .get(messageId) as GiveawayRow | undefined;

    if (!giveaway) {
        await interaction.reply({
            content: "Giveaway not found.",
            flags: [ MessageFlags.Ephemeral ]
        });
        return;
    }

    if (interaction.user.id !== giveaway.host && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({
            content: "This isn't your giveaway.",
            flags: [ MessageFlags.Ephemeral ]
        });
        return;
    }

    const ended = await endGiveaway(interaction.client, messageId);

    await interaction.reply({
        content: ended ? 'Giveaway ended.' : 'Could not find an active giveaway with that message ID.',
        flags: [ MessageFlags.Ephemeral ]
    });
}

export function getSteamAppId(input: string): string | null {
  try {
    const url = new URL(input.trim());
    const host = url.hostname.toLowerCase();

    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !STEAM_HOSTS.has(host)) {
      return null;
    }

    const match = url.pathname.match(/\/(?:app|a)\/(\d+)/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function parseDuration(input: string) {
    const parts = input.match(/\d+(?:\.\d+)?\s*[a-zA-Z]+/g);
    if (!parts) return null;

    let total = 0;
    for (const part of parts) {
        const value = ms(part as ms.StringValue);
        if (!value) return null;
        total += value;
    }

    return total;
}