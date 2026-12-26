from ament_index_python.packages import get_package_share_path
from launch import LaunchDescription
from launch_ros.actions import Node


def generate_launch_description():
    path = get_package_share_path('moonfall_description')/'urdf/moonfall.urdf'
    return LaunchDescription([Node(package='robot_state_publisher', executable='robot_state_publisher',
                                   parameters=[dict(robot_description=path.read_text())])])
