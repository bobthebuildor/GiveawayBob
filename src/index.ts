import { Client, GatewayIntentBits, Events, EmbedBuilder, MessageFlags } from 'discord.js';
import dotenv from 'dotenv';
import * as giveawayCommand from './discord/commands/giveaway';
import { startGiveawayManager } from './giveawayManager';
import { db, GiveawayRow } from './db';

dotenv.config();

const client = new Client({
    intents: [GatewayIntentBits.Guilds]
});

client.once(Events.ClientReady, (readyClient) => {
    console.log(`Logged in as ${readyClient.user.tag}`);
    startGiveawayManager(client);
});

client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isChatInputCommand() && interaction.commandName === 'giveaway') {
        await giveawayCommand.execute(interaction);
        return;
    }

    if (interaction.isButton() && interaction.customId === 'join_giveaway') {
        const giveaway = db
            .prepare('SELECT * FROM giveaways WHERE message_id = ?')
            .get(interaction.message.id) as GiveawayRow | undefined;
        
        if (!giveaway || giveaway.ended === 1) {
            await interaction.reply({ content: 'This giveaway has already ended.', flags: MessageFlags.Ephemeral });
            return;
        }

        // STEAM AUTH HEERE

        const existing = db
            .prepare('SELECT 1 FROM entries WHERE message_id = ? AND discord_id = ?')
            .get(giveaway.message_id, interaction.user.id);
        
        if (existing) {
            db.prepare('DELETE FROM entries WHERE message_id = ? AND discord_id = ?').run(
                giveaway.message_id,
                interaction.user.id
            );
            
            await interaction.reply({ content: 'You left the giveaway.', ephemeral: true });
        } else {
            db.prepare('INSERT INTO entries (message_id, discord_id) VALUES (?, ?)').run(
                giveaway.message_id,
                interaction.user.id
            );
            await interaction.reply({ content: 'You entered the giveaway!', ephemeral: true })
        }

        const totalEntries = (
            db
                .prepare('SELECT COUNT(*) as count FROM entries WHERE message_id = ?')
                .get(giveaway.message_id) as { count: number } 
        ).count;

        const endTimestamp = Math.floor(giveaway.end_time / 1000);
        const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0]).setDescription(
            `Click the button below to enter!\n\n` +
            `**Ends:** <t:${endTimestamp}:R> (<t:${endTimestamp}:f>)\n` +
            `**Winnners:** ${giveaway.winner_count}\n` +
            `**Entries:** ${totalEntries}`
        );

        await interaction.message.edit({ embeds: [updatedEmbed] });
    }
})

client.login(process.env.DISCORD_BOT_TOKEN).catch((err) => console.error('Login failed:', err));