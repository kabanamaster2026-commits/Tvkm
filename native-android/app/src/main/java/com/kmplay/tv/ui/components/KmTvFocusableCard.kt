package com.kmplay.tv.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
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
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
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
    val shape = remember { RoundedCornerShape(20.dp) }
    val scale by animateFloatAsState(if (focused) 1.045f else 1f, label = "kmTvCardScale")
    val container by animateColorAsState(
        targetValue = when { focused -> Color(0xFF1B3A43); selected -> Color(0xFF132D39); else -> Color(0xFF101827) },
        label = "kmTvCardContainer"
    )
    val focusBorder by animateColorAsState(
        targetValue = if (focused) Color(0xFF55E6D0) else Color.Transparent,
        label = "kmTvCardFocusBorder"
    )

    Card(
        onClick = onClick,
        modifier = modifier.scale(scale).shadow(if (focused) 16.dp else 4.dp, shape).onFocusChanged { focused = it.isFocused },
        colors = CardDefaults.colors(
            containerColor = container,
            focusedContainerColor = container
        ),
        border = CardDefaults.border(
            border = Border(
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.13f)),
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
