package com.kmplay.tv.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Border
import androidx.tv.material3.Card
import androidx.tv.material3.CardDefaults
import androidx.tv.material3.ExperimentalTvMaterial3Api

/**
 * KM Play adaptation of NuvioTV's focus-aware TV card treatment.
 *
 * Original project: https://github.com/NuvioMedia/NuvioTV
 * Original component patterns: ui/components/ContentCard.kt and SidebarNavigation.kt
 * License: GNU GPL v3.0. See THIRD_PARTY_NOTICES.md and LICENSE-GPL-3.0.txt.
 */
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
fun KmTvFocusableCard(
    modifier: Modifier = Modifier,
    selected: Boolean = false,
    onClick: () -> Unit,
    content: @Composable androidx.compose.foundation.layout.BoxScope.() -> Unit
) {
    var focused by remember { mutableStateOf(false) }
    val shape = remember { RoundedCornerShape(18.dp) }
    val container by animateColorAsState(
        targetValue = if (selected) Color(0xFF173B43) else Color(0xFF111827),
        label = "kmTvCardContainer"
    )
    val focusBorder by animateColorAsState(
        targetValue = if (focused) Color(0xFF62E7D5) else Color.Transparent,
        label = "kmTvCardFocusBorder"
    )

    Card(
        onClick = onClick,
        modifier = modifier.onFocusChanged { focused = it.isFocused },
        colors = CardDefaults.colors(
            containerColor = container,
            focusedContainerColor = container
        ),
        border = CardDefaults.border(
            border = Border(
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.08f)),
                shape = shape
            ),
            focusedBorder = Border(
                border = BorderStroke(2.dp, focusBorder),
                shape = shape
            )
        ),
        shape = CardDefaults.shape(shape = shape)
    ) {
        Box(Modifier.fillMaxSize(), content = content)
    }
}
