import 'dotenv/config';
import { Client, GatewayIntentBits, Events, MessageFlags, ContainerBuilder, TextDisplayBuilder, ButtonBuilder, ActionRowBuilder, ButtonStyle, MediaGalleryItemBuilder, Partials, ChannelType } from 'discord.js';
import * as giveawayCommand from './discord/commands/giveaway';
import * as linkSteamCommand from './discord/commands/linkSteam';
import * as linkSteamChannelCommand from './discord/commands/linkSteamChannel';
import * as restrictionCommand from './discord/commands/restriction';
import * as wipeDatabaseCommand from './discord/commands/wipeDatabase';
import * as userCommand from './discord/commands/user';
import { startGiveawayManager } from './giveawayManager';
import { db, GiveawayRow, User, Winner } from './db';
import { getSteamAge, ownsGame, SteamUserResponse } from './steamUtils';
import { createSteamAuthUrl, startAuthServer } from './web/steamAuth';
import { setTimeout } from 'timers/promises';
import { modalSubmission } from './discord/commands/giveaway';

const GIVEAWAY_LINK_REGEX = /https:\/\/discord\.com\/channels\/\d+\/\d+\/\d+/;

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.DirectMessages,
    ],
    partials: [Partials.Channel],
});

export async function sendKey(giveaway: GiveawayRow, winners: Winner[]) {
    if (!giveaway.key) { await sendPrize(giveaway, winners); return; }

    const guildName = (await client.guilds.fetch(giveaway.guild_id)).name

    const keys = giveaway.key.split(',').map((k) => k.trim()).filter(Boolean);

    for (const [index, winner] of winners.entries()) {
        const key = keys[index];
        if (!key) {
            console.warn(`No key available for winner ${winner.discord_id} (index ${index})`)
            continue;
        }

        try {
            const user = await client.users.fetch(winner.discord_id);
            
            const messageContent =
                `Congratulations! You have won ${giveaway.prize} from a [giveaway](https://discord.com/channels/${giveaway.guild_id}/${giveaway.channel_id}/${giveaway.message_id}) in ${guildName}.\n` +
                `Please redeem your key as soon as possible and send proof of redemption in this DM.\n\n` +
                `Key for ${giveaway.prize}: ||\`${key}\`||\n\n` +
                `> How do I send you proof of redemption?\n` +
                `Simple! Just visit [this link](<https://store.steampowered.com/account/licenses/>), take a screenshot and reply to this message with it. You may blur out personal information, but the game name **must** be visible.\n\n`

            await user.send(messageContent);
        } catch (error) {
            console.error(`Failed to send key to ${winner.discord_id}`, error)
        }
    }
}

export async function sendPrize(giveaway: GiveawayRow, winners: Winner[]) {
    const guildName = (await client.guilds.fetch(giveaway.guild_id)).name

    for (const [index, winner] of winners.entries()) {
        try {
            const user = await client.users.fetch(winner.discord_id);

            const redemptionText = giveaway.requires_steam ?
                'As this is a game, you must reply to this message with a screenshot proving you redeemed the game as soon as you receive the key.\n\n' +
                `> How do I send you proof of redemption?\n` +
                `Simple! Just visit [this link](<https://store.steampowered.com/account/licenses/>), take a screenshot and reply to this message with it. You may blur out personal information, but the game name **must** be visible.\n\n` : '';
            
            const messageContent =
                `Congratulations! You have won ${giveaway.prize} from a [giveaway](https://discord.com/channels/${giveaway.guild_id}/${giveaway.channel_id}/${giveaway.message_id}) in ${guildName}.\n` +
                `The giveaway host will reach out to you shortly.\n` +
                `${redemptionText}\n`

            await user.send(messageContent);
        } catch (error) {
            console.error(`Failed to send key to ${winner.discord_id}`, error)
        }
    }
}

export async function grantRole(userId: string, guildId: string, roleId: string) {
    try {
        const guild = await client.guilds.fetch(guildId);
        const member = await guild.members.fetch(userId);
        await member.roles.add(roleId);
    } catch (error) {
        console.error('Failed to update roles:', error);
    }
}

export async function removeRole(userId: string, guildId: string, roleId: string) {
    try {
        const guild = await client.guilds.fetch(guildId);
        const member = await guild.members.fetch(userId);
        await member.roles.remove(roleId);
    } catch (error) {
        console.error('Failed to update roles:', error);
    }
}

export async function hasRole(userId: string, guildId: string, roleId: string): Promise<boolean> {
    try {
        const guild = await client.guilds.fetch(guildId);
        const member = await guild.members.fetch(userId);

        if (await member.roles.cache.has(roleId)) {
            return true;
        } else {
            return false;
        }

    } catch (error) {
        console.error('Failed to update roles:', error);
        return false;
    }
}

export async function sendMessage(userId: string, message: string) {
    const member = await client.users.fetch(userId);

    await member.send(message);
}

client.once(Events.ClientReady, (readyClient) => {
    console.log(`Logged in as ${readyClient.user.tag}`);
    startGiveawayManager(client);
    startAuthServer()
});

client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isChatInputCommand()) { 
        if (interaction.commandName === 'giveaway') {
            await giveawayCommand.execute(interaction);
            return;
        }
        if (interaction.commandName === 'linksteam') {
            await linkSteamCommand.execute(interaction);
            return;
        }
        if (interaction.commandName === 'restriction') {
            await restrictionCommand.execute(interaction);
            return;
        }
        if (interaction.commandName === 'linksteamchannel') {
            await linkSteamChannelCommand.execute(interaction, client);
            return;
        }
        if (interaction.commandName === 'wipedatabase') {
            await wipeDatabaseCommand.execute(interaction);
            return;
        }
        if (interaction.commandName === 'user') {
            await userCommand.execute(interaction);
            return;
        }
    }

    if (interaction.isButton() && interaction.customId === 'join_giveaway') {
        try {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            
            const giveaway = db
                .prepare('SELECT * FROM giveaways WHERE message_id = ?')
                .get(interaction.message.id) as GiveawayRow | undefined;
            
            if (!giveaway || giveaway.ended === 1) {
                await interaction.editReply({ content: 'This giveaway has already ended.'});
                return;
            }

            const user = db
                .prepare('SELECT * FROM linked_accounts WHERE discord_id = ?')
                .get(interaction.user.id) as User | undefined;

            if (interaction.user.id == giveaway.host) {
                await interaction.editReply({ content: "You silly cow! You can't join your own giveaway!"});
                return;
            }

            if (user?.is_restricted) {
                await interaction.editReply({ content: `You've been restricted from joining giveaways until <t:${user.restriction_expires}:F> (<t:${user.restriction_expires}:R>).`});
                return;
            }

            if (giveaway.requires_steam && giveaway.steam_id) {
                if (user === undefined) {
                    await interaction.editReply({ content: `Please link your Steam account using the \`/linksteam\` command.`});
                    return;
                }

                const timeCreated = await getSteamAge(user.steam_id);
                const minAgeSeconds = Number(process.env.MINIMUM_STEAM_AGE);
                const cutoffTimestamp = (Date.now() / 1000) - minAgeSeconds;
                if (timeCreated && Number(timeCreated) > cutoffTimestamp) {
                    await interaction.editReply({ content: `You may not join the giveaway, as your Steam account was created less than ${Number(process.env.MINIMUM_STEAM_AGE) / 86400} days ago.`});
                    return;
                }

                const response = await ownsGame(user.steam_id, giveaway.steam_id)

                if (response.gamesArePrivate === true) {
                    await interaction.editReply({ content: `Please set your Steam profile and game details to "Public".\nMore information here: https://help.steampowered.com/en/faqs/view/588C-C67D-0251-C276`});
                    return;
                }

                if (response.gamesArePrivate === false && response.ownsGame === true) {
                    await interaction.editReply({ content: `You already own this game, so you may not join.`});
                    return;
                }
            }

            if (process.env.MINIMUM_ACCOUNT_AGE) {
                const minAccountAgeSeconds = Number(process.env.MINIMUM_ACCOUNT_AGE);
                if (interaction.user.createdTimestamp > Date.now() - (minAccountAgeSeconds * 1000)) {
                    await interaction.editReply({
                        content: `You may not join the giveaway, as your account was created less than ${minAccountAgeSeconds / 86400} days ago.`
                    });
                    return;
                }
            }

            if (process.env.MINIMUM_TIME_IN_SERVER && interaction.guild) {
                const member = await interaction.guild.members.fetch(interaction.user.id);
                const joinedTimestamp = member.joinedTimestamp;
                const minTimeSeconds = Number(process.env.MINIMUM_TIME_IN_SERVER);
                const minTimeMs = minTimeSeconds * 1000;

                if (joinedTimestamp !== null && joinedTimestamp > Date.now() - minTimeMs) {
                    await interaction.editReply({
                        content: `You may not join the giveaway, as you have been in this server for less than ${minTimeSeconds / 86400} days.`
                    });
                    return;
                }
            }
            
            const existing = db
                .prepare('SELECT 1 FROM entries WHERE message_id = ? AND discord_id = ?')
                .get(giveaway.message_id, interaction.user.id);
            
            if (existing) {
                db.prepare('DELETE FROM entries WHERE message_id = ? AND discord_id = ?').run(
                    giveaway.message_id,
                    interaction.user.id
                );
                
                await interaction.editReply({ content: 'You left the giveaway.'});
            } else {
                db.prepare('INSERT INTO entries (message_id, discord_id) VALUES (?, ?)').run(
                    giveaway.message_id,
                    interaction.user.id
                );
                await interaction.editReply({ content: 'You entered the giveaway!'})
            }

            const totalEntries = (
                db
                    .prepare('SELECT COUNT(*) as count FROM entries WHERE message_id = ?')
                    .get(giveaway.message_id) as { count: number } 
            ).count;

            const endTimestamp = Math.floor(giveaway.end_time / 1000);
            const updatedEmbed = new ContainerBuilder()
                .setAccentColor(0x5865f2)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`## ${giveaway.prize}`)
                )
            
            const prizeImage = giveaway.prize_image;
            if (typeof prizeImage === 'string' && /^(https?:\/\/|attachment:\/\/)/i.test(prizeImage)) {
                updatedEmbed.addMediaGalleryComponents((gallery) =>
                    gallery.addItems(
                        new MediaGalleryItemBuilder({
                            description: 'Game Image',
                            media: { url: prizeImage },
                        })
                    )
                );
            }
            
            updatedEmbed
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(
                        `**Ends:** <t:${endTimestamp}:R> (<t:${endTimestamp}:f>)\n` +
                        `**Hosted by:** <@${giveaway.host}>\n` +
                        `**Winners:** ${giveaway.winner_count}\n` +
                        `**Entries:** ${totalEntries}`
                    )
                )
                .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
                    new ButtonBuilder()
                        .setCustomId('join_giveaway')
                        .setLabel('Enter')
                        .setEmoji('🎉')
                        .setStyle(ButtonStyle.Primary)
                ))

            await interaction.message.edit({ flags: MessageFlags.IsComponentsV2 as const, components: [updatedEmbed] });
        } catch (err) {
            console.error('Error handling join_giveaway:', err);
            if (interaction.deferred || interaction.replied) {
                await interaction
                    .editReply({ content: 'Something went wrong. Please try again.' })
                    .catch(() => {});
            }
        }
    }

    if (interaction.isButton() && interaction.customId === 'link_account') {
        if (!interaction.guild) {
            await interaction.reply({
                content: `This action is running outside of a server. Please try again, but in a server.`,
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        const wantsTrading = await hasRole(interaction.user.id, interaction.guild.id, process.env.UNVERIFIED_TRADING_ROLE_ID!)
        const authUrl = createSteamAuthUrl(interaction.user.id, interaction.guild.id, wantsTrading);
        
        await interaction.reply({
            content: `Link your Steam account using this link: [Link Steam](${authUrl})`,
            flags: MessageFlags.Ephemeral,
        });
    }

    if (interaction.isButton() && interaction.customId === 'wipe_database') {
        if (interaction.user.id === process.env.ADMIN_USER_ID) {
            db.exec(`
                DELETE FROM entries;
                DELETE FROM giveaways;
            `);

            await interaction.reply({
                content: `Database wiped.`,
                flags: MessageFlags.Ephemeral
            });
            return;
        } else {
            await interaction.reply({
                content: `You are not authorized to run this command.`,
                flags: MessageFlags.Ephemeral
            });
            return;
        }
    }

    if (interaction.isModalSubmit() && interaction.customId === 'start_giveaway_modal') {
        await modalSubmission(interaction)
    }
})

client.on('messageCreate', async (message) => {
    if (message.author.bot) return;

    if (message.channel.type === ChannelType.DM && message.attachments.size > 0) {
        if (!message.reference?.messageId) {
            await message.reply('Please **reply** directly to the giveaway winner message with your screenshot.');
            return;
        }
        const repliedMessage = await message.fetchReference();

        const match = repliedMessage.content.match(GIVEAWAY_LINK_REGEX);
        const giveawayLink = match ? match[0] : null;

        if (!giveawayLink) {
            await message.reply('Could not find a giveaway link in the message you replied to.');
            return;
        }

        const messageIdMatch = giveawayLink.match(
            /https?:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(?:\d+|@me)\/\d+\/(\d+)/
        );
        const giveawayMessageId = messageIdMatch ? messageIdMatch[1] : null;

        const user = db
            .prepare('SELECT * FROM linked_accounts WHERE discord_id = ?')
            .get(message.author.id) as User | undefined;
        
        const giveaway = db
                .prepare('SELECT * FROM giveaways WHERE message_id = ?')
                .get(giveawayMessageId) as GiveawayRow | undefined;

        if (!user) {
            await message.reply('Could not find your linked account.');
            return;
        }

        if (!giveaway?.steam_id) {
            await message.reply('Could not find the Steam game.');
            return;
        }

        const maxRetries = Number(process.env.MAX_RETRY_ATTEMPTS);
        const retryDelayMs = Number(process.env.RETRY_DELAY) * 1000;

        let userOwnsGame: SteamUserResponse | null = null;

        for (let i = 0; i < maxRetries; i++) {
            try {
                userOwnsGame = await ownsGame(user.steam_id, giveaway.steam_id);

                if (userOwnsGame.ownsGame || userOwnsGame.gamesArePrivate) {
                    break;
                }
            } catch (err) {
                console.error(`Steam API attempt ${i + 1} failed:`, err);
            }

            if (i < maxRetries - 1) {
                await setTimeout(retryDelayMs);
            }
        }

        if (!userOwnsGame) {
            await message.reply('Steam is not responding right now. Please try sending your proof again in a few minutes.');
            return;
        }

        if (userOwnsGame.gamesArePrivate) {
            await message.reply(`Please set your Steam profile and game details to "Public", then try sending the proof again.\nMore information here: https://help.steampowered.com/en/faqs/view/588C-C67D-0251-C276`);
            return;
        }

        if (!userOwnsGame.ownsGame) {
            await message.reply("You have not redeemed the key on your linked account. You've been temporarily restricted from joining giveaways.");

            if (user) {
                db.prepare(`UPDATE linked_accounts SET is_restricted = ?, restriction_expires = ? WHERE discord_id = ?`).run(
                    1,
                    Date.now() + 48 * 60 * 60,
                    user.discord_id
                );
            }

            const moderatorChannelId = process.env.MODERATOR_CHANNEL_ID;
            if (!moderatorChannelId) { return; }
            const moderatorChannel = await client.channels.fetch(`${process.env.MODERATOR_CHANNEL_ID}`);
            const imageUrls = message.attachments.map((a) => a.url);

            if (moderatorChannel?.isSendable()) {
                await moderatorChannel.send({
                    content: `Proof received from <@${message.author.id}> (${message.author.tag}) for [this giveaway](${giveawayLink}), but the game was not found on their account.\n` +
                    `They've been temporarily restricted from joining giveaways for 48h. \n` +
                    `You may lift their restriction using \`/restriction remove <@${message.author.id}>\`, or permanently blacklist them using \`/restriction create <@${message.author.id}>\`.\n` +
                    `Proof the user attached:\n` +
                    `${imageUrls.join('\n')}`
                })
            }
            return;
        }

        try {

            const proofChannelId = process.env.PROOF_CHANNEL_ID;
            if (!proofChannelId) { return; }

            const proofChannel = await client.channels.fetch(`${process.env.PROOF_CHANNEL_ID}`);

            if (proofChannel?.isSendable()) {
                const imageUrls = message.attachments.map((a) => a.url);
                await proofChannel.send({
                    content: `Proof received from <@${message.author.id}> (${message.author.tag}) for [this giveaway](${giveawayLink}):\n` +
                    `${imageUrls.join('\n')}`
                })

                const winners = JSON.parse(giveaway.winners!);
                const winner = winners.find((w: any) => w.discord_id === message.author.id); // adjust property name
                if (winner) {
                    winner.has_submitted_proof = true;
                }

                db.prepare(`UPDATE giveaways SET winners = ? WHERE message_id = ?`).run(
                    JSON.stringify(winners),
                    giveaway.message_id
                );

                await message.reply(
                    `Proof successfully registered! Thanks for submitting the proof :D`
                )
            }

        } catch (error) {
            console.error(`Failed to remind ${message.author.id}:`, error)
        }
    }
})

client.login(process.env.DISCORD_BOT_TOKEN).catch((err) => console.error('Login failed:', err));