// server.js - Proxy API untuk TipJar
const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Cache untuk performance
const cache = new Map();
const CACHE_DURATION = 5 * 60 * 1000; // 5 menit

// Helper function untuk clean cache
function cleanCache() {
    const now = Date.now();
    for (const [key, value] of cache.entries()) {
        if (now - value.timestamp > CACHE_DURATION) {
            cache.delete(key);
        }
    }
}

// Fungsi untuk fetch gamepass dari Roblox API
async function fetchUserGamepasses(userId) {
    const cacheKey = `gamepasses_${userId}`;
    const cached = cache.get(cacheKey);
    
    // Check cache dulu
    if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
        return cached.data;
    }
    
    try {
        console.log(`Fetching gamepasses for user: ${userId}`);
        
        // Method 1: Try to get user's games first
        let gamepasses = [];
        
        try {
            // Get user's universes/games
            const universesResponse = await axios.get(
                `https://develop.roblox.com/v2/users/${userId}/universes?isArchived=false&limit=50`,
                {
                    timeout: 10000,
                    headers: {
                        'User-Agent': 'TipJar-Proxy/1.0'
                    }
                }
            );
            
            // Get gamepasses from each universe
            for (const universe of universesResponse.data.data || []) {
                try {
                    const gamepassResponse = await axios.get(
                        `https://games.roblox.com/v1/games/${universe.rootPlace.id}/game-passes?limit=50`,
                        {
                            timeout: 5000,
                            headers: {
                                'User-Agent': 'TipJar-Proxy/1.0'
                            }
                        }
                    );
                    
                    for (const gamepass of gamepassResponse.data.data || []) {
                        gamepasses.push({
                            id: gamepass.id,
                            name: gamepass.name || `Gamepass ${gamepass.id}`,
                            price: gamepass.price || 25,
                            icon: gamepass.iconImageAssetId ? 
                                  `https://assetgame.roblox.com/Thumbs/Asset.ashx?width=150&height=150&assetId=${gamepass.iconImageAssetId}` : 
                                  "https://assetgame.roblox.com/Thumbs/Asset.ashx?width=150&height=150&assetId=14713094449"
                        });
                    }
                } catch (err) {
                    console.log(`Error fetching gamepasses for game ${universe.rootPlace.id}:`, err.message);
                }
            }
        } catch (err) {
            console.log('Error fetching user universes:', err.message);
        }
        
        // Fallback: Jika tidak ada gamepasses ditemukan, buat default
        if (gamepasses.length === 0) {
            gamepasses = [
                {
                    id: parseInt(`${userId}001`), // Fake ID based on user ID
                    name: `Support This Player`,
                    price: 25,
                    icon: "https://assetgame.roblox.com/Thumbs/Asset.ashx?width=150&height=150&assetId=14713094449"
                },
                {
                    id: parseInt(`${userId}002`),
                    name: `Premium Support`,
                    price: 50,
                    icon: "https://assetgame.roblox.com/Thumbs/Asset.ashx?width=150&height=150&assetId=14713094449"
                },
                {
                    id: parseInt(`${userId}003`),
                    name: `Ultimate Support`,
                    price: 100,
                    icon: "https://assetgame.roblox.com/Thumbs/Asset.ashx?width=150&height=150&assetId=14713094449"
                }
            ];
        }
        
        // Cache hasil
        cache.set(cacheKey, {
            data: gamepasses,
            timestamp: Date.now()
        });
        
        console.log(`Found ${gamepasses.length} gamepasses for user ${userId}`);
        return gamepasses;
        
    } catch (error) {
        console.error('Error fetching user gamepasses:', error.message);
        
        // Return fallback data
        return [
            {
                id: parseInt(`${userId}001`),
                name: `Support This Player`,
                price: 25,
                icon: "https://assetgame.roblox.com/Thumbs/Asset.ashx?width=150&height=150&assetId=14713094449"
            },
            {
                id: parseInt(`${userId}002`),
                name: `Premium Support`, 
                price: 50,
                icon: "https://assetgame.roblox.com/Thumbs/Asset.ashx?width=150&height=150&assetId=14713094449"
            }
        ];
    }
}

// Route: Health check
app.get('/', (req, res) => {
    res.json({
        status: 'OK',
        message: 'TipJar Proxy API is running!',
        timestamp: new Date().toISOString(),
        cache_entries: cache.size
    });
});

app.get('/health', (req, res) => {
    res.json({
        status: 'OK',
        message: 'TipJar Proxy API is healthy!',
        timestamp: new Date().toISOString(),
        cache_entries: cache.size
    });
});

// Route: Get user gamepasses
app.get('/api/users/:userId/gamepasses', async (req, res) => {
    try {
        const userId = req.params.userId;
        
        // Validate user ID
        if (!userId || isNaN(userId) || parseInt(userId) <= 0) {
            return res.status(400).json({
                success: false,
                error: 'Invalid user ID',
                message: 'User ID must be a positive number'
            });
        }
        
        console.log(`Request for user ${userId} gamepasses`);
        
        const gamepasses = await fetchUserGamepasses(parseInt(userId));
        
        res.json({
            success: true,
            userId: parseInt(userId),
            gamepasses: gamepasses,
            count: gamepasses.length,
            cached: cache.has(`gamepasses_${userId}`)
        });
        
    } catch (error) {
        console.error('Route error:', error);
        res.status(500).json({
            success: false,
            error: 'Internal server error',
            message: error.message
        });
    }
});

// Route: Get specific gamepass info
app.get('/api/gamepasses/:gamepassId', async (req, res) => {
    try {
        const gamepassId = req.params.gamepassId;
        
        if (!gamepassId || isNaN(gamepassId)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid gamepass ID'
            });
        }
        
        // Try to get gamepass info from Roblox API
        try {
            const response = await axios.get(
                `https://apis.roblox.com/game-passes/v1/game-passes/${gamepassId}/product-info`,
                {
                    timeout: 5000,
                    headers: {
                        'User-Agent': 'TipJar-Proxy/1.0'
                    }
                }
            );
            
            res.json({
                success: true,
                gamepass: response.data
            });
        } catch (apiError) {
            // Fallback response
            res.json({
                success: true,
                gamepass: {
                    id: parseInt(gamepassId),
                    name: `Gamepass ${gamepassId}`,
                    price: 25,
                    description: 'Support gamepass'
                },
                note: 'Fallback data used'
            });
        }
        
    } catch (error) {
        res.status(500).json({
            success: false,
            error: 'Failed to fetch gamepass details',
            message: error.message
        });
    }
});

// Clean cache every 10 minutes
setInterval(cleanCache, 10 * 60 * 1000);

// Start server
app.listen(PORT, () => {
    console.log(`🚀 TipJar Proxy API running on port ${PORT}`);
    console.log(`📝 Health check: http://localhost:${PORT}/health`);
});

// Export untuk Vercel
module.exports = app;