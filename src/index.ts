import 'dotenv/config';
import { Client, GatewayIntentBits, Events, MessageFlags, ContainerBuilder, TextDisplayBuilder, ButtonBuilder, ActionRowBuilder, ButtonStyle, MediaGalleryItemBuilder } from 'discord.js';
import * as giveawayCommand from './discord/commands/giveaway';
import * as linkSteamCommand from './discord/commands/linkSteam';
import { startGiveawayManager } from './giveawayManager';
import { db, GiveawayRow, User } from './db';
import { ownsGame } from './steamUtils';
import { startAuthServer } from './web/steamAuth';

const client = new Client({
    intents: [GatewayIntentBits.Guilds]
});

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

            if (interaction.user.id == giveaway.host) {
                await interaction.editReply({ content: "You silly cow! You can't join your own giveaway!"});
                return;
            }

            if (giveaway.requires_steam && giveaway.steam_id) {
                const user = db
                    .prepare('SELECT * FROM linked_accounts WHERE discord_id = ?')
                    .get(interaction.user.id) as User | undefined;
                
                if (user === undefined) {
                    await interaction.editReply({ content: `Please link your Steam account in <#${process.env.VERIFICATION_CHANNEL}>.`});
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
})

client.login(process.env.DISCORD_BOT_TOKEN).catch((err) => console.error('Login failed:', err));