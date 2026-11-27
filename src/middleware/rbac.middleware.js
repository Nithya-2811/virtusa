// Role-Based Access Control Middleware
export function requireRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                error: 'Authentication required'
            });
        }

        const userRole = req.user.role;
        // Administrator has blanket administrative access
        if (userRole === 'Admin' || userRole === 'Administrator') {
            return next();
        }

        if (!allowedRoles.includes(userRole)) {
            return res.status(403).json({
                success: false,
                error: `Access denied. Role '${userRole}' does not have permission for this resource.`
            });
        }

        next();
    };
}
