import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { hasRole } from '../..';
import { db, User } from '../../db';

export const data = new SlashCommandBuilder()
    .setName('user')
    .setDescription('Manage users')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand((sub) =>
        sub
            .setName('lookup')
            .setDescription('Look a user up')
            .addStringOption((opt) =>
                opt.setName('discord_id').setDescription('e.g. 998186907395702907').setRequired(true)
            )
        );

export async function execute(interaction: ChatInputCommandInteraction) {
    const discordId = interaction.options.getString('discord_id', true);

    const user = db
        .prepare('SELECT * FROM linked_accounts WHERE discord_id = ?')
        .get(discordId) as User | undefined;
    
    if (!user || user === undefined) {
        await interaction.reply({
            content: `User <@${discordId}> is not in the database.`,
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    let expiryString = ``;

    if (user?.restriction_expires) {
        expiryString = `They are restricted until <t:${user.restriction_expires}:F>`;
    }

    await interaction.reply({
        content: `Information about: <@${discordId}>\n` +
            `* [Their Steam account](https://steamcommunity.com/profiles/${user?.steam_id}) was linked <t:${Math.floor(user.linked_at / 1000)}:F>\n` +
            `* Their restriction status: ${user?.is_restricted}\n` +
            expiryString,
        flags: MessageFlags.Ephemeral,
    });
}